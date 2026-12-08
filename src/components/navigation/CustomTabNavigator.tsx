import React, { useEffect, useState } from 'react';
import { View, BackHandler } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import MapScreen from '../../screens/MapScreen';
import RoutesScreen from '../../screens/RoutesScreen';
import HomeScreen from '../../screens/HomeScreen';
import DriverScreen from '../../screens/DriverScreen';
import SettingsScreen from '../../screens/SettingsScreen';
import LoginScreen from '../../screens/LoginScreen';
import RegisterScreen from '../../screens/RegisterScreen';
import FavoritesScreen from '../../screens/FavoritesScreen';
import ProfileScreen from '../../screens/ProfileScreen';
import SearchHistoryScreen from '../../screens/SearchHistoryScreen';
import FAQScreen from '../../screens/FAQScreen';
import NoticesScreen from '../../screens/NoticesScreen';
import SupportScreen from '../../screens/SupportScreen';
import PrivacyPolicyScreen from '../../screens/PrivacyPolicyScreen';
import TermsScreen from '../../screens/TermsScreen';
import HamburgerMenu from './HamburgerMenu';
import HamburgerButton from './HamburgerButton';
import ScreenFade from './ScreenFade';
import AppSkeleton from '../ui/AppSkeleton';
import GuestTrialBanner from '../GuestTrialBanner';
import { getTheme } from '../../styles/colors';
import { useSettings } from '../../context/SettingsContext';
import { useSearch } from '../../context/SearchContext';
import { useNavChrome } from '../../context/NavChromeContext';
import { useAuth } from '../../context/AuthContext';
import { useGuestUsage } from '../../hooks/useGuestUsage';
import { AppMode, AppScreen, NavigateParams } from '../../types/navigation';
import { flattenNavSections, PASSENGER_NAV_SECTIONS } from '../../navigation/appStructure';
import { getLandingScreenForRole } from '../../navigation/landing';

/**
 * Pantallas que un conductor en servicio sí puede abrir sin salir del modo conductor.
 * El resto se redirige al panel de servicio.
 */
const DRIVER_ALLOWED_SCREENS: AppScreen[] = ['driver', 'settings', 'faq', 'privacy', 'terms', 'notices', 'support'];

const CustomTabNavigator: React.FC = () => {
  const { profile, loading, isAnonymous, signOut } = useAuth();
  const guestUsage = useGuestUsage('eta');
  const [activeScreen, setActiveScreen] = useState<AppScreen>('map');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [authScreen, setAuthScreen] = useState<'login' | 'register'>('login');
  // Pila de historial de navegación: registra las pantallas visitadas para que el
  // botón "volver" regrese siempre al lugar del que vino el usuario, sin destinos
  // codificados a mano en cada pantalla.
  const [history, setHistory] = useState<AppScreen[]>([]);
  // Ruta pendiente de abrir en detalle: se establece al navegar a 'routes' con un
  // routeId (p. ej. al tocar un favorito) y RoutesScreen la consume una sola vez.
  const [pendingRouteId, setPendingRouteId] = useState<string | null>(null);
  const { theme } = useSettings();
  const { searchState } = useSearch();
  const { chromeHidden } = useNavChrome();
  const colors = getTheme(theme === 'dark');
  const lastRedirectedUid = React.useRef<string | null>(null);

  /**
   * Modo conductor: cuando es 'driver', el driver solo ve pantallas operativas.
   * Es estado de SESIÓN, no se persiste: al entrar a la app el driver siempre
   * empieza en 'passenger' (modo conductor desactivado) y lo activa a mano desde
   * el menú. Así, reabrir la app nunca lo mete directamente al panel de servicio.
   */
  const [driverMode, setDriverModeState] = useState<AppMode>('passenger');

  /** Cambia el modo conductor (solo en memoria, sin persistir entre sesiones). */
  const setDriverMode = (mode: AppMode) => {
    setDriverModeState(mode);
  };

  // Landing por rol: se aplica en un layout effect (síncrono, antes del pintado)
  // para que un driver/admin con sesión guardada aterrice directamente en su
  // pantalla sin un fotograma intermedio del mapa. El invitado auto-creado y el
  // estado "sin usuario" ya los resuelve AuthContext antes de terminar la carga.
  React.useLayoutEffect(() => {
    if (loading) {
      return;
    }

    if (isAnonymous || !profile?.uid || !profile.role) {
      lastRedirectedUid.current = null;
      return;
    }

    if (lastRedirectedUid.current !== profile.uid) {
      const { screen, mode } = getLandingScreenForRole(profile.role);
      // Al aterrizar tras iniciar sesión, el historial previo (de invitado) ya no
      // aplica: se reinicia para que "volver" no regrese a pantallas obsoletas.
      setHistory([]);
      setActiveScreen(screen);
      setDriverModeState(mode);
      lastRedirectedUid.current = profile.uid;
    }
  }, [loading, isAnonymous, profile?.uid, profile?.role]);

  /** True si el usuario está operando en modo conductor. */
  const isInDriverMode = driverMode === 'driver' && profile?.role === 'driver';

  /**
   * Navega a una pantalla registrando la actual en el historial, para que el
   * botón "volver" pueda regresar a ella. Ignora navegar a la misma pantalla.
   */
  const navigateTo = (next: AppScreen, params?: NavigateParams) => {
    // Guardar el routeId pendiente aunque se navegue a la misma pantalla, para que
    // volver a tocar un favorito de otra ruta reabra su detalle.
    if (next === 'routes' && params?.routeId) {
      setPendingRouteId(params.routeId);
    }
    if (next === activeScreen) {
      return;
    }
    // Cap defensivo del historial para no crecer indefinidamente.
    setHistory((prev) => [...prev, activeScreen].slice(-25));
    setActiveScreen(next);
  };

  /**
   * Regresa a la pantalla anterior del historial. Si el historial está vacío,
   * cae en el panel del conductor (si opera en ese modo) o en el mapa.
   */
  const goBack = () => {
    if (history.length > 0) {
      const previous = history[history.length - 1];
      setHistory((prev) => prev.slice(0, -1));
      setActiveScreen(previous);
      return;
    }
    setActiveScreen(isInDriverMode ? 'driver' : 'map');
  };

  /** Salir del modo conductor → volver a vista pasajero */
  const exitDriverMode = () => {
    setDriverMode('passenger');
    setHistory([]);
    setActiveScreen('map');
  };

  /**
   * Botón físico de retroceso de Android.
   *
   * La navegación es propia (estado `activeScreen` + pila `history`), así que nada la conecta con
   * el gesto de retroceso del sistema: sin esto, atrás cierra la app desde cualquier pantalla
   * interior, tirando por la borda el destino elegido o el formulario a medio llenar. En iOS y web
   * `BackHandler` es un no-op, así que registrar el listener es inocuo.
   */
  useEffect(() => {
    const rootScreen: AppScreen = isInDriverMode ? 'driver' : 'map';

    const onBackPress = () => {
      if (isMenuOpen) {
        setIsMenuOpen(false);
        return true;
      }
      if (history.length > 0) {
        goBack();
        return true;
      }
      if (activeScreen !== rootScreen) {
        setActiveScreen(rootScreen);
        return true;
      }
      // Ya en la pantalla raíz y sin historial: dejar que el sistema cierre la app.
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
    // `goBack` se recrea en cada render pero solo depende de `history` e `isInDriverMode`,
    // que ya están en la lista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScreen, history, isMenuOpen, isInDriverMode]);

  /**
   * Redirecciones por rol y por modo.
   *
   * Van en un efecto y no en el render: llamar a `setActiveScreen` mientras se renderiza este mismo
   * componente provoca un render extra inmediato y, en React 19, riesgo de bucle. El render de
   * abajo ya devuelve la pantalla correcta en el mismo fotograma; esto solo sincroniza el estado.
   */
  useEffect(() => {
    if (loading) {
      return;
    }
    if (activeScreen === 'driver' && profile?.role !== 'driver') {
      setActiveScreen('map');
      return;
    }
    if (isInDriverMode && !DRIVER_ALLOWED_SCREENS.includes(activeScreen)) {
      setActiveScreen('driver');
    }
  }, [loading, activeScreen, profile?.role, isInDriverMode]);

  /** Cerrar menú automáticamente cuando cambia la pantalla activa */
  useEffect(() => {
    if (isMenuOpen) {
      setIsMenuOpen(false);
    }
    // Solo depende de activeScreen: cuando el usuario navega a otra pantalla,
    // cerramos el menú. NO incluir isMenuOpen para evitar el bucle donde
    // abrir el menú dispara este efecto y lo cierra inmediatamente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScreen]);

  // Esqueleto de la app mientras verifica autenticación
  if (loading) {
    return <AppSkeleton />;
  }

  const toggleMenu = () => {
    setIsMenuOpen(!isMenuOpen);
  };

  /** Aplanar todos los items válidos para validar claves */
  const validKeys = new Set(flattenNavSections(PASSENGER_NAV_SECTIONS).map((i) => i.key));

  const handleMenuItemPress = (key: string) => {
    if (key === 'login') {
      setAuthScreen('login');
      navigateTo('auth');
    } else if (key === 'register') {
      setAuthScreen('register');
      navigateTo('auth');
    } else if (key === 'driver') {
      if (profile?.role === 'driver') {
        setDriverMode('driver');
        navigateTo('driver');
      } else {
        setAuthScreen('login');
        navigateTo('auth');
      }
    } else if (key === 'logout') {
      void handleLogout();
    } else if (key === 'exit-driver-mode') {
      void exitDriverMode();
    } else if (validKeys.has(key as any)) {
      navigateTo(key as AppScreen);
    } else {
      // Fallback: si la clave es una pantalla válida, navegar a ella.
      // Incluye 'faq' porque el menú del conductor lo ofrece pero no forma
      // parte de PASSENGER_NAV_SECTIONS (validKeys).
      const knownScreens: AppScreen[] = ['map', 'routes', 'home', 'settings', 'auth', 'favorites', 'profile', 'faq'];
      if (knownScreens.includes(key as AppScreen)) {
        navigateTo(key as AppScreen);
      }
    }
  };

  /** Cerrar sesión y limpiar modo conductor */
  const handleLogout = async () => {
    await signOut();
    setDriverMode('passenger');
    setHistory([]);
    setActiveScreen('map');
  };

  const renderScreen = () => {
    // Pantalla de autenticación
    if (activeScreen === 'auth') {
      if (authScreen === 'register') {
        return <RegisterScreen navigation={{
          navigate: (screen: string) => {
            if (screen === 'Login') {
              setAuthScreen('login');
            } else if (screen === 'privacy' || screen === 'terms') {
              navigateTo(screen);
            } else {
              navigateTo('map');
            }
          },
          goBack,
        }} />;
      }
      return <LoginScreen navigation={{
        navigate: (screen: string) => {
          if (screen === 'Register') {
            setAuthScreen('register');
          } else if (screen === 'privacy' || screen === 'terms') {
            navigateTo(screen);
          } else {
            navigateTo('map');
          }
        },
        goBack,
      }} />;
    }

    // Pantalla de conductor (solo si está autenticado como driver). Si no lo es, se pinta el mapa
    // y el efecto de redirección corrige `activeScreen` — sin tocar estado durante el render.
    if (activeScreen === 'driver') {
      if (profile?.role === 'driver') {
        return <DriverScreen onExitDriverMode={exitDriverMode} onOpenMenu={toggleMenu} />;
      }
      return <MapScreen />;
    }

    // En modo conductor, bloquear pantallas de pasajero
    if (isInDriverMode && !DRIVER_ALLOWED_SCREENS.includes(activeScreen)) {
      return <DriverScreen onExitDriverMode={exitDriverMode} onOpenMenu={toggleMenu} />;
    }

    // Pantallas normales (disponibles para todos en modo pasajero)
    switch (activeScreen) {
      case 'map':
        // Invitado con cupo agotado: no puede ver el mapa ni calcular ETA.
        if (guestUsage.exhausted) {
          return (
            <GuestTrialBanner
              remaining={guestUsage.remaining}
              limit={guestUsage.limit}
              onPressCreateAccount={() => {
                setAuthScreen('register');
                navigateTo('auth');
              }}
            />
          );
        }
        return <MapScreen guestUsageRemaining={guestUsage.isGuest ? guestUsage.remaining : undefined} />;
      case 'routes':
        return (
          <RoutesScreen
            initialRouteId={pendingRouteId}
            onInitialRouteConsumed={() => setPendingRouteId(null)}
            onExternalBack={goBack}
            onOpenMenu={toggleMenu}
          />
        );
      case 'home':
        return <HomeScreen navigation={{ navigate: navigateTo, goBack }} onOpenMenu={toggleMenu} />;
      case 'settings':
        return <SettingsScreen navigation={{ navigate: navigateTo, goBack }} />;
      case 'favorites':
        return <FavoritesScreen navigation={{ navigate: navigateTo, goBack }} />;
      case 'search-history':
        return <SearchHistoryScreen navigation={{ navigate: navigateTo, goBack }} />;
      case 'profile':
        return <ProfileScreen navigation={{ navigate: navigateTo, goBack }} />;
      case 'notices':
        return <NoticesScreen navigation={{ navigate: navigateTo, goBack }} />;
      case 'support':
        return <SupportScreen navigation={{ navigate: navigateTo, goBack }} />;
      case 'faq':
        return <FAQScreen navigation={{ navigate: navigateTo, goBack }} />;
      case 'privacy':
        return <PrivacyPolicyScreen navigation={{ navigate: navigateTo, goBack }} />;
      case 'terms':
        return <TermsScreen navigation={{ navigate: navigateTo, goBack }} />;
      default:
        // El fallback también respeta el bloqueo de mapa para invitados agotados.
        if (guestUsage.exhausted) {
          return (
            <GuestTrialBanner
              remaining={guestUsage.remaining}
              limit={guestUsage.limit}
              onPressCreateAccount={() => {
                setAuthScreen('register');
                navigateTo('auth');
              }}
            />
          );
        }
        return <MapScreen guestUsageRemaining={guestUsage.isGuest ? guestUsage.remaining : undefined} />;
    }
  };

  /** Pantallas con su propio header (back propio) — ocultan la hamburguesa */
  const screensWithoutHamburger: AppScreen[] = ['settings', 'auth', 'faq', 'privacy', 'terms', 'favorites', 'search-history', 'profile', 'notices', 'support'];
  const hideHamburger = screensWithoutHamburger.includes(activeScreen);
  // El panel del conductor tiene su propio botón de menú integrado en la barra superior,
  // así que se oculta el botón flotante global para que no tape el contenido.
  // 'routes' y 'home' llevan el botón dentro de su cabecera de marca.
  const hideFloatingButton = hideHamburger || ['driver', 'routes', 'home'].includes(activeScreen);

  return (
    <View style={{
      flex: 1,
      backgroundColor: colors.gray100
    }}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      {/* Contenido de la pantalla */}
      <View style={{ flex: 1 }}>
        <ScreenFade screenKey={activeScreen}>
          {renderScreen()}
        </ScreenFade>
      </View>

      {/* Botón hamburguesa */}
      {!hideFloatingButton && !isMenuOpen && searchState !== 'expanded' && !chromeHidden && (
        <HamburgerButton onPress={toggleMenu} />
      )}

      {/* Menú lateral - Solo mostrar si no estamos en configuración ni en pantallas con header propio */}
      {!hideHamburger && (
        <HamburgerMenu
          isOpen={isMenuOpen}
          onToggle={toggleMenu}
          onItemPress={handleMenuItemPress}
          activeItem={activeScreen}
          isAnonymous={isAnonymous}
          driverMode={driverMode}
          onExitDriverMode={exitDriverMode}
          onLogout={handleLogout}
          onGoToAuth={() => {
            setAuthScreen('register');
            navigateTo('auth');
          }}
        />
      )}
    </View>
  );
};

export default CustomTabNavigator;