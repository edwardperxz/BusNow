import { showAlert } from '../../../services/appAlert';
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ScrollView,
} from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLockNav } from '../../../context/NavChromeContext';
import { useWideWeb } from '../../../hooks/useWideWeb';
import AppHeader from '../../../components/ui/AppHeader';
import { contentWidth, type } from '../../../styles/tokens';
import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { useAuth } from '../../../context/AuthContext';
import { auth } from '../../../services/firebaseApp';
import busTrackingService, { isUnauthenticatedError } from '../../../services/firebaseBusTracking';
import { useDriverRoutes } from '../hooks/useDriverRoutes';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { SkeletonGroup } from '../../../components/ui/Skeletons';
import DriverRouteManager from './DriverRouteManager';
import DriverActiveTime from './DriverActiveTime';
import { DriverTrackingScheduler } from '../../../services/driverTrackingScheduler';
import { RUNTIME_CONFIG } from '../../../config/runtimeConfig';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';
import { useDriverTracking } from '../context/DriverTrackingContext';
import { reportIncident, IncidentType } from '../../../services/incidentService';
import {
  startBackgroundTracking,
  stopBackgroundTracking,
  requestTrackingPermissions,
  isBackgroundTrackingActive,
  isBackgroundTrackingSupported,
  getTrackingStartedAt,
} from '../../../services/driverBackgroundLocation';
import { translate } from '../../../services/i18n';

// En nativo (iOS/Android) el envío de ubicación lo realiza la tarea en segundo plano, que
// sobrevive a la pantalla apagada y a salir de la app. En web se mantiene el scheduler en
// primer plano (no hay tarea de fondo en el navegador).
const IS_NATIVE = Platform.OS === 'ios' || Platform.OS === 'android';

interface DriverDashboardPanelProps {
  /** Callback cuando el conductor quiere salir del modo conductor */
  onExitDriverMode?: () => void;
  /** Abre el menú lateral (hamburguesa) */
  onOpenMenu?: () => void;
}

/**
 * Panel del Conductor — pantalla única.
 *
 * Diseño enfocado en una sola acción esencial: iniciar/detener el servicio que
 * comparte la ubicación GPS. El estado del servicio tiene una única fuente de
 * verdad (la tarjeta de estado) y todo lo demás (ruta, reporte de incidente,
 * salir) queda como secundario para no saturar al conductor mientras opera.
 */
export default function DriverDashboardPanel({ onExitDriverMode, onOpenMenu }: DriverDashboardPanelProps) {
  const { theme, t } = useSettings();
  const { profile, user } = useAuth();
  const colors = getTheme(theme === 'dark');
  const { routes, loading: routesLoading } = useDriverRoutes();
  const [showRouteManager, setShowRouteManager] = useState(false);
  const { horizontalPadding } = useResponsiveLayout();
  const { isTracking, setIsTracking } = useDriverTracking();

  const [currentLocation, setCurrentLocation] = useState<Location.LocationObject | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState(profile?.currentRouteId ?? '');
  const [serviceStartTime, setServiceStartTime] = useState<Date | null>(null);
  const schedulerRef = useRef<DriverTrackingScheduler | null>(null);
  // La suscripción de ubicación se guarda en un ref (no en estado) para no re-renderizar
  // al iniciar el servicio. Un re-render por `setSubscription` disparaba el efecto de
  // limpieza y detenía el scheduler recién creado, apagando el servicio solo.
  const subscriptionRef = useRef<Location.LocationSubscription | null>(null);
  const shownAuthAlertRef = useRef(false);
  // Fallos de envío consecutivos por "unauthenticated". En móvil, un parpadeo transitorio
  // de sesión/token no debe apagar el servicio: el scheduler reintenta con backoff y el
  // cliente refresca el token. Solo se detiene tras varios fallos seguidos (pérdida real).
  const authFailuresRef = useRef(0);
  const AUTH_FAILURE_THRESHOLD = 3;
  // Evita repetir el aviso de "requiere dev build" en cada arranque dentro de Expo Go.
  const devBuildWarnedRef = useRef(false);
  // True si la sesión de rastreo actual usa la tarea de fondo (dev build). Falso en web/Expo Go
  // (envío en primer plano vía scheduler). Determina cómo detener el servicio.
  const usingBackgroundRef = useRef(false);

  // La ruta la asigna el administrador, pero el conductor elige el sentido de cada vuelta: sin esto
  // el regreso se publicaba como si siguiera en el viaje de ida. Se recuerda en el dispositivo.
  const routeChoiceKey = profile?.uid ? `driver.routeChoice.${profile.uid}` : null;

  useEffect(() => {
    let cancelled = false;
    const assigned = profile?.currentRouteId ?? '';
    setSelectedRouteId(assigned);
    if (routeChoiceKey) {
      void AsyncStorage.getItem(routeChoiceKey).then((saved) => {
        if (!cancelled && saved) setSelectedRouteId(saved);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [profile?.currentRouteId, routeChoiceKey]);

  const handleSelectRoute = (routeId: string) => {
    setSelectedRouteId(routeId);
    setShowRouteManager(false);
    if (routeChoiceKey) void AsyncStorage.setItem(routeChoiceKey, routeId);
  };

  const stopTracking = (options?: { silent?: boolean; authExpired?: boolean }) => {
    const silent = options?.silent === true;
    const authExpired = options?.authExpired === true;
    const busId = String(profile?.busNumber || '').trim();

    const finalLocation = currentLocation
      ? {
          latitude: currentLocation.coords.latitude,
          longitude: currentLocation.coords.longitude,
          heading: currentLocation.coords.heading || undefined,
          speed: currentLocation.coords.speed ? currentLocation.coords.speed * 3.6 : undefined,
        }
      : undefined;

    if (usingBackgroundRef.current) {
      // Fondo (dev build): detener la tarea (limpia el foreground service y el contexto
      // persistido). La señal de "inactive" la envía el propio servicio.
      void stopBackgroundTracking(finalLocation ? { ...finalLocation, authExpired } : undefined);
      usingBackgroundRef.current = false;
    } else {
      // Web o Expo Go: enviar "inactive" y detener el scheduler de primer plano.
      if (busId && selectedRouteId && finalLocation && !authExpired) {
        void busTrackingService.sendDriverLocation(
          busId,
          selectedRouteId,
          finalLocation.latitude,
          finalLocation.longitude,
          finalLocation.heading,
          finalLocation.speed,
          'inactive'
        );
      }
    }

    if (schedulerRef.current) {
      schedulerRef.current.stop();
      schedulerRef.current = null;
    }

    if (subscriptionRef.current) {
      subscriptionRef.current.remove();
      subscriptionRef.current = null;
    }
    setIsTracking(false);
    setServiceStartTime(null);

    if (authExpired && !silent) {
      showAlert(t('driver.sessionExpiredTitle'), t('driver.sessionExpiredMessage'));
    } else if (!silent) {
      showAlert(t('driver.serviceStoppedTitle'), t('driver.serviceStoppedMessage'));
    }
  };

  // Limpieza al desmontar el componente. En NATIVO no se detiene la tarea en segundo plano:
  // ese es justamente el objetivo (el servicio sigue aunque el conductor salga de la app o se
  // desmonte la pantalla). Solo se libera el watch de primer plano que alimenta la UI y, en web,
  // el scheduler de envío. Al volver a montar, el efecto de reconciliación resincroniza la UI.
  useEffect(() => {
    return () => {
      if (schedulerRef.current) {
        schedulerRef.current.stop();
        schedulerRef.current = null;
      }
      if (subscriptionRef.current) {
        subscriptionRef.current.remove();
        subscriptionRef.current = null;
      }
    };
  }, []);

  // Reconciliación al montar (nativo): si la tarea en segundo plano ya está corriendo (p. ej. el
  // conductor salió y volvió a la app, o el SO relanzó el proceso), restaurar el estado de la UI
  // y el contador de tiempo, y reenganchar el watch de primer plano para refrescar la ubicación.
  useEffect(() => {
    if (!IS_NATIVE) return;
    let cancelled = false;

    (async () => {
      const active = await isBackgroundTrackingActive();
      if (cancelled || !active) return;

      const startedAt = await getTrackingStartedAt();
      if (cancelled) return;

      usingBackgroundRef.current = true;
      setIsTracking(true);
      setServiceStartTime(startedAt ? new Date(startedAt) : new Date());

      if (!subscriptionRef.current) {
        try {
          const sub = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.High,
              timeInterval: Math.min(4000, RUNTIME_CONFIG.tracking.updateIntervalMs),
              distanceInterval: Math.max(2, Math.floor(RUNTIME_CONFIG.tracking.minDistanceMeters / 2)),
            },
            (newLocation) => setCurrentLocation(newLocation)
          );
          if (cancelled) {
            sub.remove();
          } else {
            subscriptionRef.current = sub;
          }
        } catch {
          // El watch de primer plano es solo para la UI; si falla, la tarea de fondo sigue enviando.
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si el usuario pierde la sesión Firebase mientras rastrea, detener todo.
  // Se observa el `user` reactivo del AuthContext, pero con un DEBOUNCE: en móvil,
  // `onAuthStateChanged` puede emitir null de forma transitoria (parpadeo de sesión al
  // restaurar/refrescar el token). Solo se detiene si la sesión sigue ausente tras la
  // espera y `auth.currentUser` también es null (confirmación real de expiración).
  useEffect(() => {
    if (!isTracking || user) return;

    const id = setTimeout(() => {
      if (!auth.currentUser) {
        if (!shownAuthAlertRef.current) {
          shownAuthAlertRef.current = true;
        }
        stopTracking({ authExpired: true });
      }
    }, 5000);

    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isTracking]);

  /** `true` si el permiso de fondo ya está concedido o la persona acepta el aviso previo. */
  const confirmBackgroundLocationUse = async (): Promise<boolean> => {
    const current = await Location.getBackgroundPermissionsAsync().catch(() => null);
    if (current?.status === 'granted') return true;

    return new Promise((resolve) => {
      showAlert(
        t('driver.locationDisclosureTitle'),
        t('driver.locationDisclosureMessage'),
        [
          { text: t('driver.locationDisclosureDecline'), style: 'cancel', onPress: () => resolve(false) },
          { text: t('driver.locationDisclosureAccept'), onPress: () => resolve(true) },
        ],
        { cancelable: false, onDismiss: () => resolve(false) }
      );
    });
  };

  const startTracking = async () => {
    try {
      const busId = String(profile?.busNumber || '').trim();
      if (!busId) {
        showAlert(t('common.error'), t('driver.busRequired'));
        return;
      }

      if (!selectedRouteId) {
        showAlert(t('common.error'), t('driver.routeRequired'));
        return;
      }

      // Solo usuarios con sesión real de Firebase pueden enviar ubicación.
      // Los invitados (guest_...) tienen auth.currentUser === null.
      if (!auth.currentUser) {
        showAlert(t('common.error'), t('driver.loginRequired'));
        return;
      }

      // ¿El entorno soporta rastreo en segundo plano real? Verdadero en dev client / build propio;
      // FALSO en Expo Go (sin TaskManager ni la clave de ubicación "Always"). Determina si se pide
      // el permiso de background y si se usa la tarea de fondo o una degradación a primer plano.
      const backgroundSupported = await isBackgroundTrackingSupported();

      // Google Play exige explicar el uso de la ubicación en segundo plano ANTES del diálogo del
      // sistema y que la persona lo acepte.
      if (backgroundSupported && !(await confirmBackgroundLocationUse())) {
        return;
      }

      // Permisos.
      if (backgroundSupported) {
        // Se requiere también el permiso de segundo plano ("Permitir siempre") para seguir
        // capturando con la pantalla apagada o la app en background.
        const perms = await requestTrackingPermissions();
        if (!perms.foreground) {
          showAlert(t('common.error'), t('driver.permissionDenied'));
          return;
        }
        if (!perms.background) {
          // Sin "Permitir siempre" el SO puede matar el servicio al apagar la pantalla o salir de
          // la app. Se avisa y no se arranca: el objetivo es rastreo continuo en segundo plano.
          showAlert(
            t('driver.backgroundPermissionTitle'),
            t('driver.backgroundPermissionMessage')
          );
          return;
        }
      } else {
        // Web o Expo Go: solo permiso de primer plano (pedir el de background aquí lanzaría en
        // Expo Go porque su Info.plist no trae la clave "Always").
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          showAlert(t('common.error'), t('driver.permissionDenied'));
          return;
        }
        // En Expo Go el servicio solo vive en primer plano: avisar una vez que el fondo real
        // requiere un dev build / build propio.
        if (IS_NATIVE && !devBuildWarnedRef.current) {
          devBuildWarnedRef.current = true;
          showAlert(t('driver.devBuildRequiredTitle'), t('driver.devBuildRequiredMessage'));
        }
      }

      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setCurrentLocation(loc);

      // Resetear la bandera de alerta de auth para esta sesión de tracking.
      shownAuthAlertRef.current = false;

      // Resetear el contador de fallos de auth al arrancar esta sesión de tracking.
      authFailuresRef.current = 0;

      if (backgroundSupported) {
        // Nativo con soporte: la tarea en segundo plano es la fuente de envío. Sobrevive a la
        // pantalla apagada y a salir de la app (foreground service en Android / backgroundModes en iOS).
        usingBackgroundRef.current = true;
        await startBackgroundTracking({
          busId,
          routeId: selectedRouteId,
          initialLocation: {
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            heading: loc.coords.heading || undefined,
            speed: loc.coords.speed ? loc.coords.speed * 3.6 : undefined,
          },
        });

        // Watch de primer plano SOLO para refrescar la UI (ubicación actual, reporte de incidentes).
        // No envía: de eso se encarga la tarea de fondo.
        const sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: Math.min(4000, RUNTIME_CONFIG.tracking.updateIntervalMs),
            distanceInterval: Math.max(2, Math.floor(RUNTIME_CONFIG.tracking.minDistanceMeters / 2)),
          },
          (newLocation) => setCurrentLocation(newLocation)
        );
        subscriptionRef.current = sub;

        setIsTracking(true);
        setServiceStartTime(new Date());
        showAlert(t('driver.serviceStartedTitle'), t('driver.serviceStartedMessage'));
        return;
      }

      // ── Web / Expo Go: envío SOLO en primer plano vía scheduler (sin tarea de fondo). ──
      usingBackgroundRef.current = false;
      const scheduler = new DriverTrackingScheduler(
        async ({ latitude, longitude, heading, speed, accuracy }) => {
          await busTrackingService.sendDriverLocation(
            busId,
            selectedRouteId,
            latitude,
            longitude,
            heading,
            speed,
            'active',
            accuracy
          );
          // Envío exitoso: la sesión está sana, se limpia el contador de fallos.
          authFailuresRef.current = 0;
        },
        {
          onError: (error) => {
            if (isUnauthenticatedError(error)) {
              authFailuresRef.current += 1;

              // Tolerar fallos transitorios: el scheduler reintenta con backoff y el
              // cliente refresca el token entre intentos. No apagar aún.
              if (authFailuresRef.current < AUTH_FAILURE_THRESHOLD) {
                return;
              }

              // Detener el scheduler para evitar reintentos infinitos.
              scheduler.stop();
              schedulerRef.current = null;

              // Evitar mostrar múltiples alerts por el mismo evento.
              if (!shownAuthAlertRef.current) {
                shownAuthAlertRef.current = true;
                setIsTracking(false);
                setServiceStartTime(null);
                showAlert(t('driver.sessionExpiredTitle'), t('driver.sessionExpiredMessage'));
              }
              return;
            }
            // Otros errores (p. ej. rate limit `resource-exhausted`) NO detienen el
            // servicio: el scheduler reintenta con backoff.
          },
        }
      );

      schedulerRef.current = scheduler;
      scheduler.start();
      scheduler.queueLocation(
        {
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          heading: loc.coords.heading || undefined,
          speed: loc.coords.speed ? loc.coords.speed * 3.6 : undefined,
          accuracy: loc.coords.accuracy ?? undefined,
        },
        { sendImmediately: true }
      );

      const sub = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: Math.min(4000, RUNTIME_CONFIG.tracking.updateIntervalMs),
          distanceInterval: Math.max(2, Math.floor(RUNTIME_CONFIG.tracking.minDistanceMeters / 2)),
        },
        (newLocation) => {
          setCurrentLocation(newLocation);
          scheduler.queueLocation({
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude,
            heading: newLocation.coords.heading || undefined,
            speed: newLocation.coords.speed ? newLocation.coords.speed * 3.6 : undefined,
            accuracy: newLocation.coords.accuracy ?? undefined,
          });
        }
      );

      subscriptionRef.current = sub;
      setIsTracking(true);
      setServiceStartTime(new Date());
      showAlert(t('driver.serviceStartedTitle'), t('driver.serviceStartedMessage'));
    } catch (error) {
      console.error('Error iniciando tracking:', error);
      showAlert(t('common.error'), t('driver.startError'));
    }
  };

  const handleReportIncident = () => {
    const typeLabels: Record<IncidentType, string> = {
      traffic: t('driver.incidentTraffic'),
      obstruction: t('driver.incidentObstruction'),
      accident: t('driver.incidentAccident'),
    };
    const typeDesc: Record<IncidentType, string> = {
      traffic: t('driver.incidentTrafficDesc'),
      obstruction: t('driver.incidentObstructionDesc'),
      accident: t('driver.incidentAccidentDesc'),
    };

    const reportType = async (type: IncidentType) => {
      if (!currentLocation) {
        showAlert(t('common.error'), t('driver.incidentNoLocation'));
        return;
      }
      // Los incidentes vigentes son públicos: se identifica el bus, no la cuenta de quien conduce.
      const driverId = String(profile?.busNumber || '').trim() || 'sin-bus';
      const saved = await reportIncident({
        driverId,
        routeId: selectedRouteId || null,
        type,
        lat: currentLocation.coords.latitude,
        lng: currentLocation.coords.longitude,
      });

      if (saved) {
        showAlert(t('driver.incidentReported'), typeDesc[type]);
      } else {
        showAlert(t('common.error'), t('driver.incidentReportFailed') ?? translate('system.incidentSaveFailed'));
      }
    };

    showAlert(
      t('driver.incidentReportTitle'),
      t('driver.incidentReportQuestion'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: typeLabels.traffic, onPress: () => void reportType('traffic') },
        { text: typeLabels.obstruction, onPress: () => void reportType('obstruction') },
        { text: typeLabels.accident, onPress: () => void reportType('accident') },
      ]
    );
  };

  /**
   * Detener el servicio es el botón más grande y más centrado de la pantalla, y el conductor lo
   * tiene delante mientras conduce: un roce accidental cortaba el rastreo en vivo para todos los
   * pasajeros que esperaban ese bus, sin preguntar nada. Salir del modo conductor —bastante menos
   * grave— sí confirmaba, así que la asimetría estaba invertida.
   */
  const confirmStopTracking = () => {
    showAlert(
      t('driver.stopServiceConfirmTitle'),
      t('driver.stopServiceConfirmMessage'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('driver.stopServiceConfirm'), style: 'destructive', onPress: () => stopTracking() },
      ]
    );
  };

  const handleExitMode = () => {
    if (!onExitDriverMode) return;
    showAlert(
      t('driver.exitModeTitle'),
      t('driver.exitModeMessage'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('driver.exitModeConfirm'), onPress: () => onExitDriverMode() },
      ]
    );
  };

  // En la web ancha la barra superior siempre está visible: se desactiva mientras dure el servicio.
  useLockNav(isTracking);
  const wideWeb = useWideWeb();

  const selectedRoute = routes.find((r) => r.id === selectedRouteId);
  const statusColor = isTracking ? colors.busActive : colors.busInactive;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Con el servicio activo se oculta el menú: el conductor debe detener el servicio antes de
          navegar a otras partes de la app. */}
      <AppHeader
        title={t('driver.title')}
        subtitle={profile?.name}
        onMenu={!isTracking ? onOpenMenu : undefined}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            maxWidth: contentWidth.reading,
            alignSelf: 'center',
            width: '100%',
          },
        ]}
      >
        {/* Contexto compacto: bus + ruta asignada */}
        <View style={styles.identityRow}>
          {profile?.busNumber ? (
            <View style={[styles.busBadge, { backgroundColor: colors.primary }]}>
              <Ionicons name="bus" size={14} color={colors.onPrimary} style={{ marginRight: 6 }} />
              <Text style={styles.busBadgeText}>{`${t('driver.busBadgePrefix')}${profile.busNumber}`}</Text>
            </View>
          ) : null}
          <TouchableOpacity
            style={[styles.routeChip, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => setShowRouteManager(true)}
            // Cambiar de ruta con el servicio activo dejaría la posición en dos rutas.
            disabled={isTracking}
            activeOpacity={0.7}
          >
            <Ionicons name="git-branch-outline" size={14} color={colors.gray500} style={{ marginRight: 6 }} />
            {/* Con ruta ya asignada, no decir "sin ruta" mientras llega el catálogo. */}
            {routesLoading && selectedRouteId && !selectedRoute ? (
              <SkeletonGroup>
                <SkeletonBlock width={120} height={14} />
              </SkeletonGroup>
            ) : (
              <Text style={[styles.routeChipText, { color: selectedRoute ? colors.gray900 : colors.gray500 }]} numberOfLines={1}>
                {selectedRoute ? selectedRoute.name : t('driver.noRouteSelected')}
              </Text>
            )}
            <Ionicons name="chevron-forward" size={14} color={colors.gray400} style={{ marginLeft: 4 }} />
          </TouchableOpacity>
        </View>

        {/* ÚNICA fuente de verdad del estado del servicio */}
        <View
          style={[
            styles.statusHero,
            { backgroundColor: colors.surface, borderColor: `${statusColor}40` },
          ]}
        >
          <View style={[styles.statusRing, { borderColor: `${statusColor}30`, backgroundColor: `${statusColor}14` }]}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          </View>
          <Text style={[styles.statusTitle, type.display, { color: colors.text }]}>
            {isTracking ? t('driver.inService') : t('driver.outOfService')}
          </Text>
          <Text style={[styles.statusSubtitle, { color: colors.gray600 }]}>
            {isTracking ? t('driver.helpActive') : t('driver.helpInactive')}
          </Text>

          {isTracking && (
            <View style={[styles.liveInfo, { borderTopColor: colors.gray200 }]}>
              <View style={styles.liveItem}>
                <Ionicons name="radio" size={16} color={statusColor} style={{ marginRight: 6 }} />
                {/* Estado permanente, no la notificación de arranque: "el servicio se ha iniciado"
                    envejecía mal tres horas después de haberlo iniciado. */}
                <Text style={[styles.liveText, { color: colors.gray700 }]}>
                  {t('driver.serviceLiveStatus')}
                </Text>
              </View>
              <View style={styles.liveItem}>
                <Ionicons name="time-outline" size={16} color={colors.primaryText} style={{ marginRight: 6 }} />
                <DriverActiveTime
                  startedAt={serviceStartTime}
                  label={t('driver.activeTime')}
                  style={[styles.liveText, { color: colors.gray700 }]}
                />
              </View>
            </View>
          )}
        </View>

        {/* Acción esencial: iniciar / detener servicio */}
        <TouchableOpacity
          style={[styles.mainButton, { backgroundColor: isTracking ? colors.busDelayed : colors.primary }]}
          activeOpacity={0.85}
          onPress={() => {
            if (isTracking) {
              confirmStopTracking();
              return;
            }
            void startTracking();
          }}
        >
          <Ionicons
            name={isTracking ? 'stop-circle' : 'play-circle'}
            size={26}
            color="#fff"
            style={{ marginRight: 10 }}
          />
          <Text style={[styles.mainButtonText, type.title, { color: '#FFFFFF' }]}>
            {isTracking ? t('driver.stopService') : t('driver.startService')}
          </Text>
        </TouchableOpacity>

        {/* Extras discretos */}
        {isTracking && (
          <TouchableOpacity
            style={[styles.secondaryButton, { borderColor: colors.error }]}
            onPress={handleReportIncident}
            activeOpacity={0.7}
          >
            <Ionicons name="warning-outline" size={18} color={colors.error} style={{ marginRight: 8 }} />
            <Text style={[styles.secondaryButtonText, { color: colors.error }]}>{t('driver.emergency')}</Text>
          </TouchableOpacity>
        )}

        {/* Con el servicio activo se oculta la salida del modo conductor: hay que detener
            el servicio primero. */}
        {/* En la web ancha la salida ya está en la barra superior. */}
        {onExitDriverMode && !isTracking && !wideWeb && (
          <TouchableOpacity style={styles.exitButton} onPress={handleExitMode} activeOpacity={0.7}>
            <Ionicons name="exit-outline" size={16} color={colors.gray500} style={{ marginRight: 6 }} />
            <Text style={[styles.exitButtonText, { color: colors.gray500 }]}>{t('driver.exitMode')}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Modal de gestión de rutas */}
      <DriverRouteManager
        visible={showRouteManager}
        selectedRouteId={selectedRouteId}
        onSelect={handleSelectRoute}
        onClose={() => setShowRouteManager(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingTop: 20,
    paddingBottom: 32,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 20,
  },
  busBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  busBadgeText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
  routeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  routeChipText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  statusHero: {
    borderRadius: 20,
    borderWidth: 1.5,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  statusRing: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  statusDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  statusTitle: {
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 6,
    textAlign: 'center',
  },
  statusSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  liveInfo: {
    alignSelf: 'stretch',
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    gap: 8,
  },
  liveItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveText: {
    fontSize: 13,
    fontWeight: '600',
  },
  mainButton: {
    height: 68,
    borderRadius: 18,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 4,
  },
  mainButtonText: {
    color: '#fff',
    fontSize: 19,
    fontWeight: '800',
  },
  secondaryButton: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  exitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    marginTop: 4,
  },
  exitButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
