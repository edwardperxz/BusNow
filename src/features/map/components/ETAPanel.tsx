import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '../../../hooks/useAppTheme';
import { useSettings } from '../../../context/SettingsContext';
import { useAuth } from '../../../context/AuthContext';
import { useDynamicETA } from '../../../hooks/useDynamicETA';
import { useNearbyBoardingOptions, type NearbyBoardingOption } from '../../../hooks/useNearbyBoardingOptions';
import { useMapScreenState } from '../hooks/useMapScreenState';
import { selectBusTowardStop, allBusesPassedStop, countStopsBetween } from '../utils/selectBus';
import { formatArrivalTime, formatEtaMinutes, getFriendlyEtaError, remainingSeconds } from '../utils/eta';
import { CommonStyles } from '../../../styles/colors';
import { getDeviceId } from '../../../utils/deviceId';
import { consumeMapUsage } from '../../../services/mapUsageService';
import { encodePolyline } from '../../../utils/polyline';
import type { MapCoordinate } from '../types';
import ArrivalAlertControl, { useArrivalAlert } from '../../arrivalAlert/ArrivalAlertControl';
import { arrivalAlertKey } from '../../arrivalAlert/arrivalAlert';

// El botón hamburguesa (CustomTabNavigator) flota en la esquina superior izquierda con estas
// medidas fijas. El header del panel reserva ese espacio para no quedar tapado por él.
const HAMBURGER_TOP = Platform.OS === 'ios' ? 54 : 44;
const HAMBURGER_BUTTON_SIZE = 46;

// Tiempo que una tarjeta "el bus ya pasó" permanece visible antes de retirarse de la lista.
const PASSED_CARD_TTL_MS = 45_000; // 45 s

// Cadencia del contador local del ETA: cada segundo se recalcula el tiempo restante para que la
// cuenta atrás baje en vivo SIN lanzar nuevas peticiones.
const COUNTDOWN_TICK_MS = 1_000;

// ETA "vivo" de una ruta: se guarda la última duración calculada por el servidor junto al instante
// en que la midió. El tiempo mostrado se deriva restando lo transcurrido, y CADA respuesta del
// backend vuelve a anclar ambos valores: por eso la cuenta atrás se corrige sola si el bus se
// retrasa, en lugar de bajar ciegamente hasta cero.
interface EtaCountdown {
  durationSeconds: number;
  anchorMs: number;
  /** Confianza del último cálculo, para el indicador sutil del detalle. */
  source?: 'traffic' | 'route' | 'estimate';
}

interface ETAPanelProps {
  /** Abre el mapa completo (respaldo persistente para explorar rutas). */
  onOpenMap?: () => void;
  /** Muestra el botón "Ver mapa" persistente (Modo híbrido). */
  showExpandButton?: boolean;
  /** Cuando se provee (> = 0), muestra un badge de usos restantes en el header. */
  guestUsageRemaining?: number;
}

/**
 * Pantalla minimalista de ETA ("saber cuándo llega el bus"): sin mapa interactivo.
 *
 * Flujo en dos pasos, pensado para no bombardear con información:
 * 1. LISTA — tarjetas de las rutas que se pueden tomar cerca (una por ruta, con su parada de
 *    abordaje). No se calcula ningún ETA (ahorro de batería y peticiones).
 * 2. DETALLE — al tocar una tarjeta se traza esa ruta, se suscribe a sus buses y se muestra en
 *    grande el tiempo de llegada del bus a esa parada (useDynamicETA se resuscribe en vivo).
 */
export default function ETAPanel({ onOpenMap, showExpandButton = false, guestUsageRemaining }: ETAPanelProps) {
  const { colors } = useAppTheme();
  const { t, language } = useSettings();
  const { isAnonymous, profile, user } = useAuth();

  // Clave de uso del invitado (deviceId) para descontar el cupo de prueba por consulta.
  const [deviceId, setDeviceId] = useState<string | null>(null);
  useEffect(() => {
    void getDeviceId().then(setDeviceId);
  }, []);

  // Rutas cuya sesión de seguimiento ya descontó cupo en esta pantalla.
  const chargedSessions = useRef<Set<string>>(new Set());

  // El cupo de prueba se descuenta por SESIÓN DE SEGUIMIENTO (una ruta seguida), no por petición:
  // el ETA se refresca solo mientras el pasajero mira la pantalla, y cobrarle cada refresco
  // agotaría las 20 pruebas en un par de minutos de espera. Solo aplica a invitados.
  const consumeTrackingSession = useCallback(
    (routeId: string) => {
      if (!isAnonymous || chargedSessions.current.has(routeId)) {
        return;
      }
      chargedSessions.current.add(routeId);
      const usageUserKey = profile?.uid || user?.uid || deviceId || 'anonymous';
      void consumeMapUsage({
        eventType: 'eta',
        userKey: usageUserKey,
        isGuest: true,
      }).catch(() => {
        // best-effort: un fallo al registrar el uso no debe romper la experiencia.
      });
    },
    [isAnonymous, profile?.uid, user?.uid, deviceId]
  );

  // Reutiliza el estado del mapa para ubicación, buses y trazado de la ruta seleccionada, sin
  // renderizar el mapa.
  const {
    location,
    locationDenied,
    locationRetrying,
    canAskLocation,
    retryLocation,
    routeCoordinates,
    activeRouteStops,
    buses,
    selectedBusId,
    setSelectedBusId,
    selectRoute,
    activeRouteId,
  } = useMapScreenState();

  const userCoordinate = useMemo<MapCoordinate | null>(
    () =>
      location ? { latitude: location.coords.latitude, longitude: location.coords.longitude } : null,
    [location]
  );

  const {
    data: options,
    loading: optionsLoading,
    error: optionsError,
    refetch: refetchOptions,
  } = useNearbyBoardingOptions(userCoordinate);

  // Tarjeta seleccionada (paso 2). null = se muestra la lista (paso 1) y NO se calcula ETA.
  const [selected, setSelected] = useState<NearbyBoardingOption | null>(null);

  // Rutas cuyo bus YA rebasó la parada de abordaje ("ya se fue"): su tarjeta se pinta en rojo y no
  // se puede seleccionar. Se determina SIEMPRE por dirección —todos los buses de la ruta proyectan
  // por delante de la parada, o el servidor lo confirma sobre el trazado—, nunca porque una cuenta
  // atrás haya llegado a cero: un bus parado en un semáforo no es un bus perdido.
  const [passedRoutes, setPassedRoutes] = useState<Set<string>>(() => new Set());
  // Rutas "ya pasó" que ya cumplieron su tiempo en pantalla y se retiran de la lista.
  const [removedRoutes, setRemovedRoutes] = useState<Set<string>>(() => new Set());
  const removalTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // ETA "vivo" por ruta: cada respuesta del backend REANCLA duración e instante de medición, y
  // entre respuestas el tiempo mostrado baja en local. Así la cuenta atrás se corrige sola.
  const [routeEtas, setRouteEtas] = useState<Map<string, EtaCountdown>>(() => new Map());
  // Marca de tiempo que avanza cada segundo para refrescar la cuenta atrás mostrada.
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Al cambiar la ubicación/lista, si la tarjeta seleccionada ya no existe, se vuelve a la lista.
  useEffect(() => {
    if (selected && !options.some((option) => option.route.id === selected.route.id)) {
      setSelected(null);
    }
  }, [options, selected]);

  // Traza la ruta seleccionada (carga su polyline y suscribe sus buses) solo al entrar al detalle.
  useEffect(() => {
    if (selected && selected.route.id !== activeRouteId) {
      selectRoute(selected.route.id);
    }
  }, [selected, activeRouteId, selectRoute]);

  const target = selected?.target ?? null;

  // Elige el bus de la ruta que se aproxima a la parada de abordaje (objetivo del ETA).
  useEffect(() => {
    if (!target || buses.length === 0) {
      setSelectedBusId(null);
      return;
    }
    const result = selectBusTowardStop({ buses, boardingStop: target, routeCoordinates });
    setSelectedBusId(result?.busId ?? null);

    // Detección real de "ya pasó": si todos los buses de esta ruta rebasaron la parada de abordaje,
    // se marca la ruta como perdida (tarjeta roja, no seleccionable). En modo prueba los buses reales
    // no incluyen las rutas mock, así que este camino no interfiere con las tarjetas sembradas.
    const routeId = selected?.route.id;
    if (routeId && allBusesPassedStop({ buses, boardingStop: target, routeCoordinates })) {
      setPassedRoutes((prev) => {
        if (prev.has(routeId)) return prev;
        const next = new Set(prev);
        next.add(routeId);
        return next;
      });
    }
  }, [buses, target, routeCoordinates, setSelectedBusId, selected?.route.id]);

  // Bus elegido, para medir sobre el trazado cuántas paradas le quedan antes de la de abordaje.
  const selectedBus = useMemo(
    () => buses.find((bus) => bus.busId === selectedBusId) ?? null,
    [buses, selectedBusId]
  );

  // El trazado real de la ruta se envía al backend para que calcule el ETA por el camino que el bus
  // está OBLIGADO a recorrer, y no por el atajo que devolvería un ruteo libre.
  const routePolyline = useMemo(
    () => (routeCoordinates.length >= 2 ? encodePolyline(routeCoordinates) : undefined),
    [routeCoordinates]
  );

  const stopsAheadCount = useMemo(() => {
    if (!selectedBus || !target) {
      return undefined;
    }
    return countStopsBetween({
      stops: activeRouteStops,
      busLocation: { latitude: selectedBus.latitude, longitude: selectedBus.longitude },
      boardingStop: target,
      routeCoordinates,
    });
  }, [selectedBus, target, activeRouteStops, routeCoordinates]);

  const {
    eta,
    loading: etaLoading,
    error: etaError,
    refetch: refetchEta,
    busPassed: serverBusPassed,
    busFixStale,
  } = useDynamicETA({
    busId: selectedBusId || '',
    stopLocation: target,
    // El seguimiento sigue vivo mientras el detalle está abierto: el ETA se recalcula con cadencia
    // adaptativa (más frecuente cuanto menos falta) en vez de anclarse una vez y bajar a ciegas.
    enabled: Boolean(selectedBusId && target),
    routePolyline,
    stopsAheadCount,
    routeId: selected?.route.id,
    // El cupo de invitado lo descuenta el panel una vez por sesión de seguimiento
    // (ver consumeTrackingSession): los refrescos en vivo no deben cobrarse.
    skipUsageConsumption: true,
  });

  const hasBus = Boolean(selectedBusId) && buses.length > 0;

  // El servidor confirmó, proyectando sobre el trazado, que el bus dejó atrás la parada.
  useEffect(() => {
    const routeId = selected?.route.id;
    if (!routeId || !serverBusPassed) {
      return;
    }
    setPassedRoutes((prev) => {
      if (prev.has(routeId)) return prev;
      const next = new Set(prev);
      next.add(routeId);
      return next;
    });
  }, [selected?.route.id, serverBusPassed]);

  // Reancla el ETA de la ruta abierta con CADA respuesta del backend (no solo la primera): esa es la
  // corrección que hace que el tiempo suba cuando el bus se retrasa en vez de caer hasta cero.
  useEffect(() => {
    const routeId = selected?.route.id;
    if (!routeId || !eta || eta.durationSeconds <= 0) {
      return;
    }
    setRouteEtas((prev) => {
      const current = prev.get(routeId);
      if (
        current &&
        current.durationSeconds === eta.durationSeconds &&
        current.anchorMs === eta.anchorMs &&
        current.source === eta.source
      ) {
        return prev;
      }
      const next = new Map(prev);
      next.set(routeId, {
        durationSeconds: eta.durationSeconds,
        anchorMs: eta.anchorMs,
        source: eta.source,
      });
      return next;
    });
  }, [selected?.route.id, eta]);

  // Ticker: mientras haya alguna cuenta atrás activa, refresca `nowTick` cada segundo para que el
  // tiempo mostrado baje en vivo. Sin cuentas atrás activas no hay intervalo (ahorro de recursos).
  useEffect(() => {
    if (routeEtas.size === 0) {
      return;
    }
    const interval = setInterval(() => setNowTick(Date.now()), COUNTDOWN_TICK_MS);
    return () => clearInterval(interval);
  }, [routeEtas.size]);

  // Una ruta marcada como perdida deja de mostrar cuenta atrás: el número anclado ya no describe
  // nada real. (Antes ocurría al revés: el cero producía el "ya pasó".)
  useEffect(() => {
    setRouteEtas((prev) => {
      let changed = false;
      const next = new Map(prev);
      passedRoutes.forEach((routeId) => {
        if (next.delete(routeId)) changed = true;
      });
      return changed ? next : prev;
    });
  }, [passedRoutes]);

  // Programa el retiro de la lista de cada tarjeta "ya pasó" tras su tiempo en pantalla.
  useEffect(() => {
    passedRoutes.forEach((routeId) => {
      if (removedRoutes.has(routeId) || removalTimers.current.has(routeId)) {
        return;
      }
      const timer = setTimeout(() => {
        setRemovedRoutes((prev) => {
          const next = new Set(prev);
          next.add(routeId);
          return next;
        });
        removalTimers.current.delete(routeId);
      }, PASSED_CARD_TTL_MS);
      removalTimers.current.set(routeId, timer);
    });
  }, [passedRoutes, removedRoutes]);

  // Limpia los timers de retiro al desmontar.
  useEffect(() => {
    const timers = removalTimers.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const currentRouteId = selected?.route.id ?? null;

  // Selección de tarjeta (paso 1 → 2): abre el seguimiento en vivo de ESA ruta.
  const handleSelectCard = useCallback(
    (option: NearbyBoardingOption) => {
      // Una ruta cuyo bus ya se fue no ofrece nada que seguir.
      if (passedRoutes.has(option.route.id)) {
        return;
      }
      setSelected(option);
      // Abrir el detalle inicia una sesión de seguimiento: se descuenta una sola vez por ruta.
      consumeTrackingSession(option.route.id);
    },
    [passedRoutes, consumeTrackingSession]
  );

  const currentRoutePassed = currentRouteId ? passedRoutes.has(currentRouteId) : false;

  // Aviso "tu bus está cerca": usa el ETA vigente (no el guardado en la lista) y se cancela solo si
  // el bus pasa, pierde señal o se cambia de ruta.
  const arrivalAlert = useArrivalAlert({
    targetKey: currentRoutePassed ? null : arrivalAlertKey(currentRouteId, target),
    reliable: hasBus && !busFixStale,
    eta,
    routeName: selected?.route.name ?? '',
  });

  // Cuenta atrás en vivo de la ruta abierta: se deriva del último anclaje del servidor + `nowTick`,
  // así baja cada segundo y se corrige en cuanto llega una respuesta nueva.
  const currentCountdown = currentRouteId ? routeEtas.get(currentRouteId) : undefined;
  const currentRemaining = currentCountdown
    ? remainingSeconds(currentCountdown.durationSeconds, currentCountdown.anchorMs, nowTick)
    : null;

  // Tarjetas visibles en la lista: se excluyen las rutas "ya pasó" que ya cumplieron su tiempo.
  const visibleOptions = useMemo(
    () => options.filter((option) => !removedRoutes.has(option.route.id)),
    [options, removedRoutes]
  );

  const handleRetry = useCallback(() => {
    if (!currentRouteId) return;
    refetchEta();
  }, [currentRouteId, refetchEta]);

  const renderExpandButton = () =>
    showExpandButton && onOpenMap ? (
      <TouchableOpacity
        style={[styles.mapButton, { backgroundColor: colors.primary }]}
        onPress={onOpenMap}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={t('eta.viewMap')}
      >
        <Ionicons name="map-outline" size={20} color="#FFFFFF" />
        <Text style={styles.mapButtonText}>{t('eta.viewMap')}</Text>
      </TouchableOpacity>
    ) : null;

  // El mapa y la búsqueda funcionan sin ubicación: conceder el permiso nunca es obligatorio.
  const renderMapWithoutLocation = () =>
    onOpenMap ? (
      <TouchableOpacity style={styles.deniedSecondaryAction} onPress={onOpenMap} accessibilityRole="button">
        <Text style={[styles.deniedSecondaryActionText, { color: colors.primary }]}>
          {t('eta.useMapWithoutLocation')}
        </Text>
      </TouchableOpacity>
    ) : null;

  // --- Cuerpo ---------------------------------------------------------------
  let body: React.ReactNode;

  if (!userCoordinate && locationDenied) {
    // Antes, denegar el permiso dejaba "Obteniendo tu ubicación…" para siempre: sin explicación,
    // sin reintento y sin forma de seguir usando la app. Ahora es un estado con salidas.
    body = (
      <View style={styles.centerState}>
        <Ionicons name="location-outline" size={40} color={colors.gray400} />
        <Text style={[styles.stateText, { color: colors.gray800, fontWeight: '700' }]}>
          {t('map.permissionRequiredTitle')}
        </Text>
        <Text style={[styles.stateText, { color: colors.gray600 }]}>
          {t('map.permissionRequiredMessage')}
        </Text>

        <TouchableOpacity
          style={[styles.deniedPrimaryAction, { backgroundColor: colors.primary }]}
          onPress={() =>
            // Con el diálogo del sistema agotado, reintentar no haría nada: se va a Ajustes.
            !canAskLocation && Platform.OS !== 'web' ? void Linking.openSettings() : void retryLocation()
          }
          disabled={locationRetrying}
          accessibilityRole="button"
          activeOpacity={0.85}
        >
          {locationRetrying ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.deniedPrimaryActionText}>
              {!canAskLocation && Platform.OS !== 'web' ? t('eta.openDeviceSettings') : t('eta.allowLocation')}
            </Text>
          )}
        </TouchableOpacity>

        {renderMapWithoutLocation()}
      </View>
    );
  } else if (!userCoordinate) {
    body = (
      <View style={styles.centerState}>
        <Ionicons name="locate-outline" size={40} color={colors.gray400} />
        <Text style={[styles.stateText, { color: colors.gray600 }]}>{t('eta.locating')}</Text>
        {renderMapWithoutLocation()}
      </View>
    );
  } else if (selected) {
    // Paso 2: detalle con el tiempo de llegada del bus a la parada elegida.
    body = (
      <EtaDetail
        option={selected}
        colors={colors}
        t={t}
        eta={eta}
        etaLoading={etaLoading}
        etaError={etaError}
        hasBus={hasBus}
        onBack={() => setSelected(null)}
        onRetry={handleRetry}
        retryDisabled={etaLoading}
        remainingSeconds={currentRemaining}
        arrivalTime={
          currentCountdown
            ? formatArrivalTime(currentCountdown.durationSeconds, currentCountdown.anchorMs, language)
            : null
        }
        source={currentCountdown?.source}
        busFixStale={busFixStale}
        passed={currentRoutePassed}
        alertControl={<ArrivalAlertControl colors={colors} alert={arrivalAlert} />}
        expandButton={renderExpandButton()}
      />
    );
  } else if (optionsLoading && visibleOptions.length === 0) {
    body = (
      <View style={styles.centerState}>
        <Ionicons name="search-outline" size={40} color={colors.gray400} />
        <Text style={[styles.stateText, { color: colors.gray600 }]}>{t('eta.searchingNearby')}</Text>
      </View>
    );
  } else if (visibleOptions.length === 0 && optionsError) {
    body = (
      <View style={styles.centerState}>
        <Ionicons name="cloud-offline-outline" size={44} color={colors.gray400} />
        <Text style={[styles.stateTitle, { color: colors.gray800 }]}>{t('common.loadErrorTitle')}</Text>
        <Text style={[styles.stateText, { color: colors.gray500 }]}>{t('common.loadErrorHint')}</Text>
        <TouchableOpacity
          style={[styles.deniedPrimaryAction, { backgroundColor: colors.primary }]}
          onPress={refetchOptions}
          accessibilityRole="button"
        >
          <Text style={styles.deniedPrimaryActionText}>{t('common.retry')}</Text>
        </TouchableOpacity>
        {renderExpandButton()}
      </View>
    );
  } else if (visibleOptions.length === 0) {
    body = (
      <View style={styles.centerState}>
        <Ionicons name="bus-outline" size={44} color={colors.gray400} />
        <Text style={[styles.stateTitle, { color: colors.gray800 }]}>{t('eta.noRoutesNearby')}</Text>
        <Text style={[styles.stateText, { color: colors.gray500 }]}>{t('eta.noStopsHint')}</Text>
        {renderExpandButton()}
      </View>
    );
  } else {
    // Paso 1: lista de tarjetas (ruta + parada de abordaje), sin ETA.
    body = (
      <>
        <Text style={[styles.listHint, { color: colors.gray600 }]}>{t('eta.pickStopHint')}</Text>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
        >
          {visibleOptions.map((option) => {
            const countdown = routeEtas.get(option.route.id);
            const remaining = countdown
              ? remainingSeconds(countdown.durationSeconds, countdown.anchorMs, nowTick)
              : null;
            return (
              <BoardingCard
                key={option.route.id}
                option={option}
                colors={colors}
                t={t}
                passed={passedRoutes.has(option.route.id)}
                remainingSeconds={remaining}
                onPress={() => handleSelectCard(option)}
              />
            );
          })}
          {renderExpandButton()}
        </ScrollView>
      </>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.gray100 }]} edges={['left', 'right']}>
      {/* Header como barra superior: deja libre la esquina superior izquierda para la hamburguesa. */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: colors.gray900 }]} numberOfLines={1}>
            {t('eta.title')}
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.gray500 }]} numberOfLines={1}>
            {t('eta.subtitle')}
          </Text>
        </View>
        {typeof guestUsageRemaining === 'number' && guestUsageRemaining > 0 ? (
          <View style={[styles.guestUsageBadge, { backgroundColor: `${colors.accent}12` }]}>
            <Ionicons name="flash-outline" size={12} color={colors.accent} />
            <Text style={[styles.guestUsageText, { color: colors.gray600 }]}>
              {guestUsageRemaining} {t('auth.guestTrialRemainingSuffix')}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.content}>{body}</View>
    </SafeAreaView>
  );
}

// --- Tarjeta de la lista ----------------------------------------------------

interface BoardingCardProps {
  option: NearbyBoardingOption;
  colors: ReturnType<typeof useAppTheme>['colors'];
  t: ReturnType<typeof useSettings>['t'];
  /** true si el bus de esta ruta ya rebasó la parada: tarjeta en rojo y no seleccionable. */
  passed: boolean;
  /** Segundos que faltan según el último cálculo, o null si esta ruta aún no se ha seguido. */
  remainingSeconds: number | null;
  onPress: () => void;
}

function BoardingCard({ option, colors, t, passed, remainingSeconds: remaining, onPress }: BoardingCardProps) {
  const { route, stop, distanceMeters, isProjection } = option;
  // Con parada: "Abordas en {parada}". Sin parada (la ruta pasa cerca): "sobre la ruta".
  const boardingText = stop
    ? `${t('eta.boardAt')} ${stop.name}`
    : t('eta.boardingOnRoute');
  // Ruta ya seguida en esta sesión: se muestra su tiempo en vez de la distancia a la parada.
  const showsEta = remaining !== null && !passed;
  const minutes = remaining !== null ? formatEtaMinutes(remaining) : null;
  // Por debajo del minuto no se dice "0 min": el bus está llegando, y eso es lo accionable.
  const etaText = minutes === null ? t('eta.arrivingNow') : `±${minutes} min`;
  // Solo el estado "ya pasó" bloquea la tarjeta; seguir una ruta ya seguida no cuesta cupo extra.
  const disabled = passed;
  // Color de acento de la tarjeta: rojo cuando el bus ya pasó, primario en caso normal.
  const accent = passed ? colors.error : colors.primary;
  const accessibilityLabel = passed
    ? `${route.name} · ${t('eta.busPassed')}`
    : showsEta
      ? `${route.name} · ${etaText}`
      : `${route.name} · ${boardingText}`;
  return (
    <TouchableOpacity
      style={[
        styles.card,
        { backgroundColor: colors.white, borderColor: `${accent}14` },
        passed && styles.cardPassed,
      ]}
      onPress={onPress}
      activeOpacity={disabled ? 1 : 0.9}
      // No seleccionable (pasada o en cooldown): se conserva el render para que el usuario la vea.
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
    >
      {/* Franja de marca lateral: da la sensación de "pase" guardado, limpia y sutil. */}
      <View style={[styles.cardAccent, { backgroundColor: accent }]} />
      <View style={[styles.cardIcon, { backgroundColor: `${accent}14` }]}>
        <Ionicons name={passed ? 'bus-outline' : 'bus'} size={24} color={accent} />
      </View>
      <View style={styles.cardBody}>
        <Text style={[styles.cardRoute, { color: passed ? colors.gray700 : colors.gray900 }]} numberOfLines={1}>
          {route.name}
        </Text>
        <View style={styles.cardStopRow}>
          <Ionicons
            name={passed ? 'close-circle-outline' : isProjection ? 'git-branch-outline' : 'location-outline'}
            size={14}
            color={passed ? colors.error : colors.gray500}
          />
          <Text
            style={[styles.cardStop, { color: passed ? colors.error : colors.gray600 }]}
            numberOfLines={1}
          >
            {passed ? t('eta.busPassed') : boardingText}
          </Text>
        </View>
      </View>
      <View style={styles.cardTrailing}>
        {showsEta ? (
          // Ruta en seguimiento: el tiempo en vivo ocupa el lugar del indicador de selección.
          <View style={[styles.cardEtaPill, { backgroundColor: `${colors.primary}12` }]}>
            <Ionicons name="time" size={14} color={colors.primary} />
            <Text style={[styles.cardEtaText, { color: colors.primary }]} numberOfLines={1}>
              {etaText}
            </Text>
          </View>
        ) : (
          <>
            <View style={[styles.cardDistancePill, { backgroundColor: `${accent}12` }]}>
              <Text style={[styles.cardDistance, { color: accent }]}>
                {passed ? t('eta.busPassedCard') : formatDistanceMeters(distanceMeters)}
              </Text>
            </View>
            <View style={[styles.cardChevron, { backgroundColor: passed ? `${colors.error}12` : colors.gray100 }]}>
              <Ionicons
                name={passed ? 'close' : 'chevron-forward'}
                size={18}
                color={passed ? colors.error : colors.gray500}
              />
            </View>
          </>
        )}
      </View>
    </TouchableOpacity>
  );
}

// --- Detalle con ETA --------------------------------------------------------

interface EtaDetailProps {
  option: NearbyBoardingOption;
  colors: ReturnType<typeof useAppTheme>['colors'];
  t: ReturnType<typeof useSettings>['t'];
  eta: ReturnType<typeof useDynamicETA>['eta'];
  etaLoading: boolean;
  etaError: string | null;
  hasBus: boolean;
  onBack: () => void;
  onRetry: () => void;
  /** true mientras se recalcula el ETA: deshabilita el botón "Reintentar". */
  retryDisabled: boolean;
  /** Segundos que faltan, derivados del último anclaje del servidor y el tick de un segundo. */
  remainingSeconds: number | null;
  /** Hora de llegada ("3:45 p.m."), fija entre recálculos. */
  arrivalTime: string | null;
  /** Confianza del cálculo; se traduce en un punto de color, sin tecnicismos. */
  source?: 'traffic' | 'route' | 'estimate';
  /** true si el último reporte del bus es demasiado viejo para calcular nada honesto. */
  busFixStale: boolean;
  /** true si el bus de esta ruta ya rebasó la parada de abordaje: se muestra el estado "ya pasó". */
  passed: boolean;
  alertControl: React.ReactNode;
  expandButton: React.ReactNode;
}

// Punto de confianza: verde = tráfico real del momento, ámbar = ruta sin tráfico, gris = estimación.
const CONFIDENCE = {
  traffic: { color: '#34A853', key: 'eta.confidenceTraffic' },
  route: { color: '#F9AB00', key: 'eta.confidenceRoute' },
  estimate: { color: '#9AA0A6', key: 'eta.confidenceEstimate' },
} as const;

function EtaDetail({
  option,
  colors,
  t,
  eta,
  etaLoading,
  etaError,
  hasBus,
  onBack,
  onRetry,
  retryDisabled,
  remainingSeconds: remaining,
  arrivalTime,
  source,
  busFixStale,
  passed,
  alertControl,
  expandButton,
}: EtaDetailProps) {
  const { route, stop } = option;
  const directionLabel = `${route.originTerminalName || route.origin} → ${route.destinationTerminalName || route.destination}`;
  // Con parada: nombre de la parada. Sin parada: punto de abordaje sobre la ruta (proyección).
  const boardingValue = stop ? stop.name : t('eta.boardingOnRoute');

  let etaContent: React.ReactNode;
  if (passed) {
    // El bus ya rebasó la parada de abordaje: no hay ETA que ofrecer, se informa que se fue.
    etaContent = (
      <>
        <Ionicons name="close-circle-outline" size={32} color={colors.error} />
        <Text style={[styles.noBusText, { color: colors.error }]}>{t('eta.busPassed')}</Text>
        <Text style={[styles.hintText, { color: colors.gray500 }]}>{t('eta.busPassedHint')}</Text>
      </>
    );
  } else if (busFixStale) {
    // El bus dejó de reportar: seguir contando sobre su última posición sería inventar un número.
    etaContent = (
      <>
        <Ionicons name="cellular-outline" size={32} color={colors.gray400} />
        <Text style={[styles.noBusText, { color: colors.gray700 }]}>{t('eta.busSignalLost')}</Text>
        <Text style={[styles.hintText, { color: colors.gray500 }]}>{t('eta.busSignalLostHint')}</Text>
      </>
    );
  } else if (!hasBus) {
    etaContent = (
      <>
        <Text style={[styles.noBusText, { color: colors.gray700 }]}>{t('map.noBusesActive')}</Text>
        <Text style={[styles.hintText, { color: colors.gray500 }]}>{t('map.noBusesHint')}</Text>
      </>
    );
  } else if (etaLoading && !eta) {
    etaContent = <Text style={[styles.etaHero, { color: colors.gray400 }]}>{t('map.calculating')}</Text>;
  } else if (etaError && !eta) {
    etaContent = (
      <>
        <Text style={[styles.errorText, { color: colors.gray700 }]}>{getFriendlyEtaError(etaError, t)}</Text>
        <TouchableOpacity
          style={[
            styles.secondaryButton,
            { borderColor: colors.primary },
            retryDisabled && { borderColor: colors.gray300, opacity: 0.6 },
          ]}
          onPress={onRetry}
          disabled={retryDisabled}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('map.arrivalRetry')}
          accessibilityState={{ disabled: retryDisabled }}
        >
          <Ionicons name="refresh" size={16} color={retryDisabled ? colors.gray400 : colors.primary} />
          <Text style={[styles.secondaryButtonText, { color: retryDisabled ? colors.gray400 : colors.primary }]}>
            {t('map.arrivalRetry')}
          </Text>
        </TouchableOpacity>
      </>
    );
  } else if (remaining !== null) {
    const minutes = formatEtaMinutes(remaining);
    const confidence = CONFIDENCE[source ?? 'estimate'];
    etaContent = (
      <>
        <Text style={[styles.etaLabel, { color: colors.gray500 }]}>{t('map.busArrivalHeadline')}</Text>
        {/* Lo único grande de la pantalla: los minutos que faltan. El "±" va pegado (p. ej. "±5 min")
            para que no se lea como un rango. Por debajo del minuto se dice "está llegando". */}
        {minutes === null ? (
          <Text style={[styles.etaHero, { color: colors.gray900 }]}>{t('eta.arrivingNow')}</Text>
        ) : (
          <Text style={[styles.etaHero, { color: colors.gray900 }]}>±{minutes} min</Text>
        )}
        {arrivalTime ? (
          <Text style={[styles.arrivalText, { color: colors.gray600 }]}>
            {t('eta.arrivesAt')} {arrivalTime}
          </Text>
        ) : null}
        {/* Indicador sutil de confianza: un punto y una palabra, sin factores ni distancias. */}
        <View style={styles.liveRow}>
          <View style={[styles.liveDot, { backgroundColor: confidence.color }]} />
          <Text style={[styles.hintText, { color: colors.gray500, marginTop: 0 }]}>
            {t(confidence.key)}
          </Text>
        </View>
      </>
    );
  } else {
    etaContent = <Text style={[styles.hintText, { color: colors.gray500 }]}>{t('map.calculating')}</Text>;
  }

  return (
    <>
      <View style={[styles.etaCard, { backgroundColor: colors.white, borderColor: `${colors.primary}1F` }]}>
        <View style={[styles.busIcon, { backgroundColor: `${colors.primary}14` }]}>
          <Ionicons name="bus" size={32} color={colors.primary} />
        </View>

        <Text style={[styles.routeName, { color: colors.primary }]} numberOfLines={1}>
          {route.name}
        </Text>

        <View style={styles.etaContent}>{etaContent}</View>

        {alertControl}

        <View style={styles.infoRow}>
          <Ionicons name="location-outline" size={16} color={colors.gray500} />
          <Text style={[styles.infoText, { color: colors.gray600 }]} numberOfLines={1}>
            {t('eta.boardingPoint')}: {boardingValue}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Ionicons name="navigate-outline" size={16} color={colors.gray500} />
          <Text style={[styles.infoText, { color: colors.gray600 }]} numberOfLines={1}>
            {directionLabel}
          </Text>
        </View>
      </View>

      {expandButton}

      {/* Acción secundaria: recolocada debajo del panel de ETA, con área táctil amplia y buen contraste. */}
      <TouchableOpacity
        style={[styles.backButton, { backgroundColor: `${colors.primary}10`, borderColor: `${colors.primary}22` }]}
        onPress={onBack}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('eta.back')}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name="chevron-back" size={18} color={colors.primary} />
        <Text style={[styles.backText, { color: colors.primary }]}>{t('eta.back')}</Text>
      </TouchableOpacity>
    </>
  );
}

// Formatea una distancia en metros: "850 m" o "1.2 km".
function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters)) {
    return '';
  }
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    // El título arranca por debajo de la hamburguesa (que flota arriba a la izquierda) y comparte
    // el mismo margen izquierdo que el contenido, para que todo quede alineado y sin solaparse.
    paddingTop: HAMBURGER_TOP + HAMBURGER_BUTTON_SIZE + CommonStyles.spacing.xs,
    paddingHorizontal: CommonStyles.spacing.lg,
    paddingBottom: CommonStyles.spacing.sm,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '800',
  },
  headerSubtitle: {
    fontSize: 14,
    fontWeight: '500',
    marginTop: 2,
  },
  guestUsageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginLeft: 8,
    alignSelf: 'flex-start',
  },
  guestUsageText: {
    fontSize: 11,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    paddingHorizontal: CommonStyles.spacing.lg,
    paddingTop: CommonStyles.spacing.sm,
  },
  listHint: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: CommonStyles.spacing.sm,
  },
  listContent: {
    paddingBottom: CommonStyles.spacing.lg,
    gap: CommonStyles.spacing.sm,
  },
  // --- Tarjeta de la lista (estilo "pase" de Wallet: alta, alargada, espaciosa) ---
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 84,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: CommonStyles.spacing.md,
    paddingLeft: CommonStyles.spacing.md + 6,
    paddingRight: CommonStyles.spacing.md,
    ...CommonStyles.cardShadow,
  },
  cardPassed: {
    // Ruta perdida: se atenúa ligeramente para reforzar que ya no es una opción viable.
    opacity: 0.7,
  },
  cardAccent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 5,
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
  },
  cardIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
  },
  cardRoute: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  cardStopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 5,
  },
  cardStop: {
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
  cardTrailing: {
    alignItems: 'flex-end',
    gap: 8,
  },
  cardDistancePill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  cardDistance: {
    fontSize: 13,
    fontWeight: '700',
  },
  cardChevron: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Píldora del ETA que sustituye al indicador de selección mientras la ruta está en cooldown.
  cardEtaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  cardEtaText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  // --- Detalle ---
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    marginTop: CommonStyles.spacing.md,
  },
  backText: {
    fontSize: 16,
    fontWeight: '700',
  },
  etaCard: {
    borderRadius: 28,
    borderWidth: 1,
    paddingVertical: CommonStyles.spacing.xl,
    paddingHorizontal: CommonStyles.spacing.lg,
    alignItems: 'center',
    ...CommonStyles.cardShadow,
  },
  busIcon: {
    width: 68,
    height: 68,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: CommonStyles.spacing.md,
  },
  routeName: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  etaContent: {
    alignItems: 'center',
    minHeight: 90,
    justifyContent: 'center',
  },
  etaLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  etaHero: {
    fontSize: 52,
    fontWeight: '800',
    letterSpacing: -1,
    marginTop: 2,
  },
  arrivalText: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 2,
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  noBusText: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  hintText: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 4,
  },
  errorText: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  infoText: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    paddingVertical: 15,
    marginTop: CommonStyles.spacing.lg,
  },
  mapButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingBottom: 60,
    paddingHorizontal: 28,
  },
  deniedPrimaryAction: {
    marginTop: 8,
    minHeight: 48,
    minWidth: 220,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    paddingHorizontal: 24,
  },
  deniedPrimaryActionText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  deniedSecondaryAction: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  deniedSecondaryActionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  stateText: {
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
  },
  stateTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    marginTop: 8,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
