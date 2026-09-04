import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
  Modal,
  TouchableWithoutFeedback,
  StatusBar,
  Platform,
  useWindowDimensions,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import BrandLogo from '../brand/BrandLogo';
import { getTheme } from '../../styles/colors';
import { useSettings } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { useGuestUsage } from '../../hooks/useGuestUsage';
import {
  PASSENGER_NAV_SECTIONS,
  DRIVER_NAV_SECTIONS,
  NavSection,
  NavItem,
} from '../../navigation/appStructure';

/** Misma fuente que la pantalla de ajustes, para que las dos no se contradigan al publicar. */
const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

interface HamburgerMenuProps {
  isOpen: boolean;
  onToggle: () => void;
  onItemPress: (key: string) => void;
  activeItem: string;
  isAnonymous?: boolean;
  onLogout?: () => void;
  driverMode?: string;
  onExitDriverMode?: () => void;
  /** Cuando el invitado agotó su cupo, permite ir a la pantalla de registro. */
  onGoToAuth?: () => void;
}

const HamburgerMenu: React.FC<HamburgerMenuProps> = ({
  isOpen,
  onToggle,
  onItemPress,
  activeItem,
  isAnonymous = false,
  onLogout,
  driverMode,
  onExitDriverMode,
  onGoToAuth,
}) => {
  const { theme, t } = useSettings();
  const { profile } = useAuth();
  const guestUsage = useGuestUsage('eta');
  const colors = getTheme(theme === 'dark');
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const slideAnim = useRef(new Animated.Value(-screenWidth * 0.85)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;

  const isInDriverMode = driverMode === 'driver' && profile?.role === 'driver';
  const userRole = profile?.role || (isAnonymous ? 'anonymous' : 'passenger');

  const sections: NavSection[] = isInDriverMode
    ? DRIVER_NAV_SECTIONS
    : PASSENGER_NAV_SECTIONS.filter(
        (section) =>
          !section.visibleFor || section.visibleFor.includes(userRole as any),
      );

  const handleItemPress = useCallback((item: NavItem) => {
    if (item.key === 'logout' && onLogout) {
      onLogout();
      onToggle();
    } else if (item.key === 'exit-driver-mode' && onExitDriverMode) {
      onExitDriverMode();
      onToggle();
    } else {
      onItemPress(item.key);
      onToggle();
    }
  }, [onLogout, onExitDriverMode, onItemPress, onToggle]);

  // Cerrar menú con Escape en web
  useEffect(() => {
    if (Platform.OS !== 'web' || !isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onToggle();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onToggle]);

  const [shouldRender, setShouldRender] = useState(false);
  const animatingRef = useRef(false);

  // Animación de apertura/cierre del menú. Se ejecuta solo cuando `isOpen` cambia.
  // El guard `animatingRef` evita re-inicios si el efecto se dispara de nuevo durante
  // la animación (p. ej. por re-render del padre que invalida refs de Animated.Value).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (animatingRef.current) return;

    if (isOpen) {
      setShouldRender(true);
      animatingRef.current = true;
      slideAnim.setValue(-screenWidth * 0.85);
      overlayOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 280,
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(overlayOpacity, {
          toValue: 1,
          duration: 280,
          useNativeDriver: false,
          isInteraction: false,
        }),
      ]).start(({ finished }) => {
        animatingRef.current = false;
        if (!finished) {
          // Animación interrumpida: reintentar
          if (isOpen) {
            slideAnim.setValue(-screenWidth * 0.85);
            overlayOpacity.setValue(0);
            Animated.parallel([
              Animated.timing(slideAnim, {
                toValue: 0,
                duration: 280,
                useNativeDriver: true,
                isInteraction: false,
              }),
              Animated.timing(overlayOpacity, {
                toValue: 1,
                duration: 280,
                useNativeDriver: false,
                isInteraction: false,
              }),
            ]).start(() => { animatingRef.current = false; });
          }
        }
      });
    } else if (shouldRender) {
      animatingRef.current = true;
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: -screenWidth * 0.85,
          duration: 250,
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration: 250,
          useNativeDriver: false,
          isInteraction: false,
        }),
      ]).start(({ finished }) => {
        animatingRef.current = false;
        if (finished) setShouldRender(false);
      });
    }
  }, [isOpen]);

  const headerColor = isInDriverMode ? '#FF9800' : colors.primary;
  const textColor = '#FFFFFF';
  const menuWidth = screenWidth * 0.85;

  const getRoleLabel = (): string => {
    // El menú del conductor solo se abre con el servicio detenido, así que no
    // afirmamos "En servicio" (sería falso): mostramos el modo activo.
    if (isInDriverMode) return t('auth.driverRole');
    if (profile?.role === 'driver') return t('auth.driverRole');
    if (profile?.role === 'admin') return t('auth.adminRole');
    if (isAnonymous) {
      if (guestUsage.exhausted) return t('auth.guestTrialExhaustedShort');
      return `${t('auth.guestTrialBadge')}`;
    }
    return t('auth.passengerRole');
  };

  const getRoleIcon = (): string => {
    if (isInDriverMode) return 'car';
    if (profile?.role === 'driver') return 'bus';
    if (profile?.role === 'admin') return 'shield-checkmark';
    return 'person';
  };

  const getDisplayName = (): string => {
    // En modo conductor priorizamos el nombre real; el bus va como subtítulo.
    if (isInDriverMode) return profile?.name || t('auth.driverRole');
    return profile?.name || 'BusNow';
  };

  const getDisplaySubtitle = (): string => {
    if (isInDriverMode) {
      return profile?.busNumber
        ? `${t('driver.busBadgePrefix')}${profile.busNumber}`
        : `${t('driver.busUnassigned')}`;
    }
    if (profile?.role === 'driver') {
      return `${t('auth.driverRole')} · Bus ${profile?.busNumber || ''}`;
    }
    if (profile?.role === 'admin') {
      return t('auth.adminRole');
    }
    if (isAnonymous) {
      return guestUsage.exhausted
        ? t('auth.guestLockedTitle')
        : `${guestUsage.remaining}/${guestUsage.limit} ${t('auth.guestTrialRemainingSuffix')}`;
    }
    return profile?.email || `${t('driver.travelCompanion')}`;
  };

  /** Traducciones para labels del menú, indexadas por item.key. */
  const menuLabelKey: Record<string, string> = {
    map: 'menu.items.map.label',
    routes: 'menu.items.routes.label',
    login: 'menu.items.login.label',
    favorites: 'menu.items.favorites.label',
    'search-history': 'menu.items.history.label',
    profile: 'menu.items.profile.label',
    settings: 'menu.items.settings.label',
    driver: isInDriverMode ? 'menu.items.servicePanel.label' : 'menu.items.activateDriver.label',
    faq: 'menu.items.faq.label',
    'exit-driver-mode': 'menu.items.exitDriver.label',
    logout: 'menu.items.logout.label',
  };
  const menuHintKey: Record<string, string> = {
    map: 'menu.items.map.hint',
    routes: 'menu.items.routes.hint',
    login: 'menu.items.login.hint',
    favorites: 'menu.items.favorites.hint',
    'search-history': 'menu.items.history.hint',
    profile: 'menu.items.profile.hint',
    settings: 'menu.items.settings.hint',
    driver: isInDriverMode ? 'menu.items.servicePanel.hint' : 'menu.items.activateDriver.hint',
    faq: 'menu.items.faq.hint',
    'exit-driver-mode': 'menu.items.exitDriver.hint',
    logout: 'menu.items.logout.hint',
  };

  /** Traduce el título de sección del menú. */
  const sectionTitle = (raw: string): string => {
    const map: Record<string, string> = {
      'Navegación': 'menu.sections.navigation',
      'Sesión': 'menu.sections.session',
      'Mi Cuenta': 'menu.sections.account',
      'Conductor': 'menu.sections.driver',
      'Operación': 'menu.sections.operation',
      'Cuenta y ayuda': 'menu.sections.accountHelp',
    };
    const key = map[raw];
    return key ? t(key) : raw;
  };

  if (!shouldRender && !isOpen) return null;

  // En web, usar Modal para posicionar el menú al nivel del viewport (escapa de contenedores
  // con overflow: hidden, SafeAreaProvider, o dimensiones limitadas).
  const MenuContent = (
    <>
      {/* Overlay de fondo */}
      <TouchableWithoutFeedback onPress={onToggle}>
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.4)',
            opacity: overlayOpacity,
            zIndex: 998,
          }}
        />
      </TouchableWithoutFeedback>

      {/* Drawer Menu */}
      <Animated.View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: menuWidth,
          height: screenHeight,
          backgroundColor: colors.white,
          zIndex: 999,
          shadowColor: '#000',
          shadowOffset: { width: 2, height: 0 },
          shadowOpacity: 0.16,
          shadowRadius: 12,
          elevation: 12,
          transform: [{ translateX: slideAnim }],
        }}
      >
        {/* Header */}
        <View
          style={{
            backgroundColor: headerColor,
            paddingTop: Platform.OS === 'web' ? 16 : Platform.OS === 'ios' ? 44 : (StatusBar.currentHeight || 24) + 16,
            paddingBottom: 20,
            paddingHorizontal: 20,
          }}
        >
          {/* Fila superior: cerrar + settings */}
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 20,
            }}
          >
            <TouchableOpacity
              onPress={onToggle}
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: 'rgba(255, 255, 255, 0.15)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={22} color={textColor} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                onItemPress('settings');
                onToggle();
              }}
              accessibilityRole="button"
              accessibilityLabel={t('settings.title')}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: 'rgba(255, 255, 255, 0.15)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="settings-outline" size={20} color={textColor} />
            </TouchableOpacity>
          </View>

          {/* Avatar + info */}
          <View style={{ alignItems: 'center' }}>
            <View
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.2)',
                width: 60,
                height: 60,
                borderRadius: 30,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 12,
              }}
            >
              <Ionicons
                name={getRoleIcon() as any}
                size={28}
                color={textColor}
              />
            </View>

            <Text
              style={{
                fontSize: 20,
                fontWeight: '700',
                color: textColor,
                marginBottom: 4,
              }}
            >
              {getDisplayName()}
            </Text>

            {/* Role badge */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: 'rgba(255, 255, 255, 0.15)',
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: 12,
              }}
            >
              <Ionicons
                name={getRoleIcon() as any}
                size={12}
                color={textColor}
                style={{ marginRight: 6 }}
              />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '500',
                  color: textColor,
                }}
              >
                {getRoleLabel()}
              </Text>
            </View>

            <Text
              style={{
                fontSize: 11,
                color: 'rgba(255, 255, 255, 0.7)',
                marginTop: 8,
              }}
            >
              {getDisplaySubtitle()}
            </Text>
          </View>
        </View>

        {/* Menu Items agrupados por sección */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: 16, paddingBottom: 8 }}
          showsVerticalScrollIndicator={false}
        >
          {sections.map((section, sIdx) => (
            <View key={section.title} style={{ marginTop: sIdx > 0 ? 8 : 0 }}>
              {/* Título de sección */}
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '600',
                  color: colors.gray400,
                  textTransform: 'uppercase',
                  letterSpacing: 0.8,
                  paddingHorizontal: 20,
                  paddingVertical: 8,
                }}
              >
                {sectionTitle(section.title)}
              </Text>

              {/* Items de la sección */}
              {section.items.map((item) => {
                const isActive = item.key === activeItem;

                return (
                  <TouchableOpacity
                    key={item.key}
                    onPress={() => handleItemPress(item)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingVertical: 12,
                      paddingHorizontal: 20,
                      marginVertical: 1,
                      borderRadius: 10,
                      backgroundColor: isActive ? `${item.color}12` : 'transparent',
                    }}
                    activeOpacity={0.7}
                  >
                    {/* Icono */}
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 18,
                        backgroundColor: isActive ? item.color : colors.gray100,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginRight: 14,
                      }}
                    >
                      <Ionicons
                        name={item.icon as any}
                        size={18}
                        color={isActive ? '#FFFFFF' : colors.gray500}
                      />
                    </View>

                    {/* Label + hint */}
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 15,
                          fontWeight: isActive ? '600' : '500',
                          color: isActive ? item.color : colors.gray800,
                        }}
                      >
                        {t(menuLabelKey[item.key] || '') || item.label}
                      </Text>
                      {menuHintKey[item.key] ? (
                        <Text
                          style={{
                            fontSize: 11,
                            color: colors.gray500,
                            marginTop: 1,
                          }}
                        >
                          {t(menuHintKey[item.key])}
                        </Text>
                      ) : null}
                    </View>

                    {/* Chevron */}
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={isActive ? item.color : colors.gray300}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </ScrollView>

        {/* Footer */}
        <View
          style={{
            paddingHorizontal: 20,
            paddingVertical: 14,
            borderTopWidth: 1,
            borderTopColor: colors.gray200,
          }}
        >
          {isAnonymous && guestUsage.exhausted && onGoToAuth ? (
            <TouchableOpacity
              onPress={onGoToAuth}
              activeOpacity={0.8}
              style={{
                backgroundColor: colors.primary,
                borderRadius: 12,
                paddingVertical: 12,
                paddingHorizontal: 16,
                alignItems: 'center',
                marginBottom: 10,
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>
                {t('auth.guestLockedCreateAccount')}
              </Text>
            </TouchableOpacity>
          ) : null}
          <BrandLogo width={84} style={{ alignSelf: 'center' }} />
          <Text
            style={{
              fontSize: 10,
              color: colors.gray400,
              textAlign: 'center',
            }}
          >
            v{APP_VERSION} · Transporte inteligente
          </Text>
        </View>
      </Animated.View>
    </>
  );

  // Usar Modal en todas las plataformas para aislar el menú de re-renders del padre
  // y posicionarlo al nivel del viewport (evita overflow: hidden, SafeAreaProvider, etc.).
  return (
    <Modal
      visible={shouldRender || isOpen}
      transparent
      animationType="none"
      statusBarTranslucent
      // Sin esto, en Android el botón físico de retroceso con el menú abierto cierra la app
      // entera en lugar del menú.
      onRequestClose={() => {
        if (isOpen) {
          onToggle();
        }
      }}
    >
      <View style={{ flex: 1 }}>{MenuContent}</View>
    </Modal>
  );
};

export default HamburgerMenu;
