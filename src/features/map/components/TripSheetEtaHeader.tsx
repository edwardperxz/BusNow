import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { getTrafficColor, getTrafficLevel } from '../utils/traffic';
import {
  formatArrivalTime,
  formatEtaMinutes,
  getFriendlyEtaError,
  remainingSeconds,
} from '../utils/eta';

export interface EtaAlternative {
  id: string;
  routeName: string;
  approxDurationText: string;
  selected: boolean;
}

export interface TripEtaData {
  durationText: string;
  durationSeconds?: number;
  freeFlowDurationSeconds?: number;
  trafficFactor?: number;
  /** Instante en que el servidor midió la duración: ancla de la cuenta atrás y de la hora de llegada. */
  anchorMs?: number;
  /** Origen del cálculo, traducido a un indicador de confianza sin tecnicismos. */
  source?: 'traffic' | 'route' | 'estimate';
}

export interface TripSheetEtaHeaderProps {
  colors: ReturnType<typeof getTheme>;
  selectedBusId: string | null;
  hasStopLocation: boolean;
  loading: boolean;
  error: string | null;
  eta: TripEtaData | null;
  lastUpdatedAt: number | null;
  isStale: boolean;
  /** Nombre de la parada de abordaje: el ETA es «el bus llega a {parada}». */
  boardingStopName?: string | null;
  /** Resumen del viaje ya formateado («21 min · 660 m caminando · 1 trasbordo»). */
  summaryText?: string | null;
  /** Hay un viaje activo pero ningún bus reportando en la ruta. */
  noBusesActive?: boolean;
  /** Próxima salida según horario; sustituye al aviso de "sin buses" cuando existe. */
  departure?: { title: string; detail: string } | null;
  /** El bus seguido ya rebasó la parada de abordaje. */
  busPassedStop?: boolean;
  onRetry?: () => void;
}

const AMBER = '#B26A00';

// Confianza del cálculo: verde = tráfico real del momento, ámbar = ruta sin tráfico, gris = estimación.
const CONFIDENCE_KEY = {
  traffic: 'eta.confidenceTraffic',
  route: 'eta.confidenceRoute',
  estimate: 'eta.confidenceEstimate',
} as const;

/**
 * ¿Hay algo de ETA que enseñar? La pantalla del mapa lo necesita para decidir si la tarjeta inferior
 * debe existir cuando todavía no hay itinerario (exploración de una ruta suelta).
 */
export function hasEtaContent(input: {
  noBusesActive?: boolean;
  selectedBusId: string | null;
  hasStopLocation: boolean;
}): boolean {
  return Boolean(input.noBusesActive) || Boolean(input.selectedBusId && input.hasStopLocation);
}

/**
 * Cabecera de la tarjeta de viaje: el tiempo de llegada del bus, o el motivo por el que aún no hay
 * uno. Antes vivía en una tarjeta flotante propia (`MapEtaCard`) que se disputaba la columna
 * vertical con el itinerario; ahora es la primera fila de la única tarjeta inferior.
 */
function TripSheetEtaHeader({
  colors,
  selectedBusId,
  hasStopLocation,
  loading,
  error,
  eta,
  lastUpdatedAt,
  isStale,
  boardingStopName,
  summaryText,
  noBusesActive = false,
  departure,
  busPassedStop = false,
  onRetry,
}: TripSheetEtaHeaderProps) {
  const { t, language } = useSettings();
  const { isSmallPhone, isDesktop } = useResponsiveLayout();
  const [now, setNow] = useState(Date.now());

  // Punto "En vivo" que late suavemente.
  const pulseAnim = useRef(new Animated.Value(0)).current;

  const heroSize = isDesktop ? 28 : isSmallPhone ? 23 : 25;
  const labelSize = isDesktop ? 15 : 14;
  const metaSize = isDesktop ? 13 : 12;
  const iconBlockSize = isDesktop ? 46 : isSmallPhone ? 38 : 42;

  // Cada segundo: la cuenta atrás debe bajar a la vista, no a saltos de medio minuto.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  const untilStopLabel = boardingStopName
    ? t('map.untilStop').replace('{stop}', boardingStopName)
    : null;

  // Bloque de ícono a la izquierda: representa el bus sin exponer IDs internos.
  const iconBlock = (iconName: React.ComponentProps<typeof Ionicons>['name'], tint: string) => (
    <View
      style={[
        styles.iconBlock,
        {
          width: iconBlockSize,
          height: iconBlockSize,
          backgroundColor: `${colors.primary}14`,
        },
      ]}
    >
      <Ionicons name={iconName} size={iconBlockSize * 0.5} color={tint} />
    </View>
  );

  const summaryLine = summaryText ? (
    <Text style={[styles.meta, { color: colors.gray600, fontSize: metaSize }]} numberOfLines={2}>
      {summaryText}
    </Text>
  ) : null;

  if (noBusesActive) {
    return (
      <View style={styles.row}>
        {departure ? iconBlock('time-outline', colors.primaryText) : iconBlock('bus-outline', colors.gray500)}
        <View style={styles.text}>
          <Text style={[styles.title, { color: colors.gray900, fontSize: labelSize + 2 }]} numberOfLines={2}>
            {departure?.title ?? t('map.noBusesActive')}
          </Text>
          <Text style={[styles.meta, { color: colors.gray600, fontSize: metaSize }]} numberOfLines={3}>
            {departure?.detail ?? t('map.noBusesHint')}
          </Text>
          {summaryLine}
        </View>
      </View>
    );
  }

  if (!selectedBusId || !hasStopLocation) {
    // Sin bus al que seguir la cabecera se reduce al resumen del viaje (si lo hay).
    return summaryLine ? (
      <View style={styles.row}>
        {iconBlock('navigate-outline', colors.primary)}
        <View style={styles.text}>{summaryLine}</View>
      </View>
    ) : null;
  }

  if (loading) {
    return (
      <View style={styles.row}>
        {iconBlock('bus', colors.primary)}
        <View style={styles.text}>
          <Text style={[styles.label, { color: colors.gray600, fontSize: metaSize }]}>
            {t('map.busArrivalHeadline')}
          </Text>
          <SkeletonBlock width={110} height={heroSize} radius={8} style={{ marginTop: 6 }} />
          {summaryLine}
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.row}>
        {iconBlock('alert-circle-outline', AMBER)}
        <View style={styles.text}>
          <Text style={[styles.title, { color: colors.gray800, fontSize: labelSize }]} numberOfLines={3}>
            {getFriendlyEtaError(error, t)}
          </Text>
          {onRetry ? (
            <TouchableOpacity
              style={[styles.retryButton, { borderColor: colors.primary }]}
              onPress={onRetry}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('map.arrivalRetry')}
            >
              <Ionicons name="refresh" size={14} color={colors.primaryText} />
              <Text style={[styles.retryText, { color: colors.primaryText, fontSize: metaSize }]}>
                {t('map.arrivalRetry')}
              </Text>
            </TouchableOpacity>
          ) : null}
          {summaryLine}
        </View>
      </View>
    );
  }

  if (!eta) {
    return summaryLine ? (
      <View style={styles.row}>
        {iconBlock('bus', colors.primary)}
        <View style={styles.text}>{summaryLine}</View>
      </View>
    ) : null;
  }

  // Color del titular según tráfico (verde/ámbar/rojo); neutro si el backend no envía datos.
  const heroColor = getTrafficColor(
    getTrafficLevel({
      trafficFactor: eta.trafficFactor,
      durationSeconds: eta.durationSeconds,
      freeFlowDurationSeconds: eta.freeFlowDurationSeconds,
    }),
    colors.gray900
  );

  // Cuenta atrás anclada al instante en que el servidor midió: entre recálculos el número baja y la
  // hora de llegada se queda quieta. (Antes se sumaba la duración a `now` y la llegada huía sola.)
  const anchorMs = eta.anchorMs ?? lastUpdatedAt ?? now;
  const remaining =
    typeof eta.durationSeconds === 'number'
      ? remainingSeconds(eta.durationSeconds, anchorMs, now)
      : null;
  const heroMinutes = remaining !== null ? formatEtaMinutes(remaining) : null;
  const arrivalTime =
    typeof eta.durationSeconds === 'number'
      ? formatArrivalTime(eta.durationSeconds, anchorMs, language)
      : null;

  const confidenceKey = CONFIDENCE_KEY[eta.source ?? 'estimate'];
  const liveColor = isStale
    ? AMBER
    : eta.source === 'traffic'
      ? '#34A853'
      : eta.source === 'route'
        ? '#F9AB00'
        : '#9AA0A6';
  const pulseScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] });
  const pulseOpacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] });

  // Titular en una sola línea: «Llega en **7 min**». Con la etiqueta en su propio renglón la
  // cabecera crecía un renglón entero, y ahora comparte tarjeta con la línea de tiempo.
  const heroLine =
    remaining === null ? (
      <Text style={[styles.hero, { color: heroColor, fontSize: heroSize }]} numberOfLines={1}>
        {eta.durationText}
      </Text>
    ) : heroMinutes === null ? (
      <Text style={[styles.hero, { color: heroColor, fontSize: heroSize }]} numberOfLines={1}>
        {t('eta.arrivingNow')}
      </Text>
    ) : (
      <Text style={[styles.label, { color: colors.gray600, fontSize: labelSize }]} numberOfLines={1}>
        {t('map.arrivesInLabel')}{' '}
        <Text style={[styles.hero, { color: heroColor, fontSize: heroSize }]}>{heroMinutes} min</Text>
      </Text>
    );

  return (
    <View style={styles.row}>
      {iconBlock('bus', colors.primary)}
      <View style={styles.text}>
        {heroLine}
        {untilStopLabel ? (
          <Text
            style={[styles.subtitle, { color: colors.gray700, fontSize: metaSize + 1 }]}
            numberOfLines={1}
          >
            {untilStopLabel}
          </Text>
        ) : null}

        <View style={styles.liveRow}>
          <View style={styles.liveDotWrap}>
            <Animated.View
              style={[
                styles.liveDotPulse,
                { backgroundColor: liveColor, opacity: pulseOpacity, transform: [{ scale: pulseScale }] },
              ]}
            />
            <View style={[styles.liveDot, { backgroundColor: liveColor }]} />
          </View>
          <Text
            style={[styles.meta, styles.liveText, { color: colors.gray600, fontSize: metaSize }]}
            numberOfLines={1}
          >
            {isStale
              ? t('map.arrivalStale')
              : arrivalTime
                ? `${t('map.arrivalLabel')} ${arrivalTime}`
                : t(confidenceKey)}
          </Text>
        </View>

        {busPassedStop ? (
          <View style={styles.liveRow}>
            <Ionicons name="alert-circle-outline" size={14} color={AMBER} />
            <Text style={[styles.meta, styles.liveText, { color: AMBER, fontSize: metaSize }]} numberOfLines={2}>
              {t('map.busPassedStop')}
            </Text>
          </View>
        ) : null}

        {summaryLine}
      </View>
    </View>
  );
}

/**
 * Memorizada: la cuenta atrás se refresca cada segundo y el resto de la tarjeta (línea de tiempo con
 * una fila por tramo) no cambia en ninguno de esos ticks. Al vivir el `setInterval` aquí dentro, el
 * re-render por segundo se queda en esta cabecera.
 */
export default React.memo(TripSheetEtaHeader);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  text: {
    flex: 1,
  },
  iconBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  label: {
    fontWeight: '600',
  },
  hero: {
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  title: {
    fontWeight: '700',
  },
  subtitle: {
    fontWeight: '600',
    marginTop: 2,
  },
  meta: {
    fontWeight: '600',
    marginTop: 3,
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  liveText: {
    flex: 1,
    marginTop: 0,
  },
  liveDotWrap: {
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  liveDotPulse: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 8,
  },
  retryText: {
    fontWeight: '700',
  },
});
