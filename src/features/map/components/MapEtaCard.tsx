import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { getTrafficColor, getTrafficLevel } from '../utils/traffic';
import { formatArrivalTime, formatEtaMinutes, getFriendlyEtaError, remainingSeconds } from '../utils/eta';
import {
  getEdgeMargin,
  getControlButtonSize,
  CARD_BORDER_RADIUS,
  FLOAT_SHADOW,
  Z_LAYERS,
  OVERLAY_BORDER,
  ELEMENT_GAP,
} from '../../../theme/mapOverlayStyles';

interface ETAData {
  durationText: string;
  durationSeconds?: number;
  freeFlowDurationSeconds?: number;
  trafficFactor?: number;
  /** Instante en que el servidor midió la duración: ancla de la cuenta atrás y de la hora de llegada. */
  anchorMs?: number;
  /** Origen del cálculo, traducido a un indicador de confianza sin tecnicismos. */
  source?: 'traffic' | 'route' | 'estimate';
}

export interface EtaAlternative {
  id: string;
  routeName: string;
  approxDurationText: string;
  selected: boolean;
}

interface MapEtaCardProps {
  colors: ReturnType<typeof getTheme>;
  selectedBusId: string | null;
  hasStopLocation: boolean;
  etaLoading: boolean;
  etaError: string | null;
  eta: ETAData | null;
  lastUpdatedAt: number | null;
  isStale: boolean;
  usageMessage?: string | null;
  // Nombre de la ruta activa, mostrado como eyebrow sobre el encabezado.
  routeName?: string | null;
  // Nombre de la parada de abordaje: cuando existe, el ETA es "el bus llega a {parada}".
  boardingStopName?: string | null;
  // Nombre de la parada de bajada, para el resumen del viaje.
  alightStopName?: string | null;
  // Duración aproximada del trayecto en bus (texto ya formateado).
  tripApproxDurationText?: string | null;
  // Hay un viaje activo pero ningún bus reportando en la ruta.
  noBusesActive?: boolean;
  // El bus seguido ya rebasó la parada de abordaje (se muestra como aviso).
  busPassedStop?: boolean;
  // Reintenta el cálculo del tiempo (usado en el estado de error).
  onRetry?: () => void;
  // Rutas alternativas (en gris, tocables); la seleccionada va resaltada.
  alternatives?: EtaAlternative[];
  onSelectAlternative?: (id: string) => void;
  /** Cuando false, oculta la tarjeta (p. ej. modal abierto). */
  overlaysVisible?: boolean;
}

const AMBER = '#B26A00';

// Confianza del cálculo: verde = tráfico real del momento, ámbar = ruta sin tráfico, gris = estimación.
const CONFIDENCE_KEY = {
  traffic: 'eta.confidenceTraffic',
  route: 'eta.confidenceRoute',
  estimate: 'eta.confidenceEstimate',
} as const;

export default function MapEtaCard({
  colors,
  selectedBusId,
  hasStopLocation,
  etaLoading,
  etaError,
  eta,
  lastUpdatedAt,
  isStale,
  usageMessage,
  routeName,
  boardingStopName,
  alightStopName,
  tripApproxDurationText,
  noBusesActive = false,
  busPassedStop = false,
  onRetry,
  alternatives = [],
  onSelectAlternative,
  overlaysVisible = true,
}: MapEtaCardProps) {
  const { t, language } = useSettings();
  const insets = useSafeAreaInsets();
  const { width, isSmallPhone, isTablet, isDesktop, isLandscape } = useResponsiveLayout();
  const [now, setNow] = useState(Date.now());
  // El aviso "sin buses" se puede cerrar con "Entendido"; vuelve a mostrarse
  // ante un viaje/ruta nuevo o cuando reaparece un bus.
  const [noBusesDismissed, setNoBusesDismissed] = useState(false);

  if (!overlaysVisible) return null;

  // Animación de entrada (fade + leve desplazamiento) para una aparición fluida.
  const enterAnim = useRef(new Animated.Value(0)).current;
  // Punto "En vivo" que late suavemente.
  const pulseAnim = useRef(new Animated.Value(0)).current;

  const horizontalInset = isDesktop ? 24 : isTablet ? 20 : isSmallPhone ? 10 : 16;
  // El panel de controles (derecha superior) ocupa ~165–180px de alto:
  // tarjeta de info (~107px) + gap (8px) + botón centrar (~60px) + offset top.
  // Para evitar solapamiento, la tarjeta ETA se ancla POR DEBAJO del panel.
  // Cálculo por dispositivo (panel top + alto tarjeta + gap + alto botón + margen):
  //   phone:     57 + 107 + 8 + 60 + 12 ≈ 244 → 250
  //   tablet:    47 + 107 + 8 + 58 + 12 ≈ 232 → 240
  //   desktop:   36 + 107 + 8 + 60 + 12 ≈ 223 → 230
  //   landscape: 18 + 95  + 6 + 50 + 10 ≈ 179 → 185
  const controlsBottom = isLandscape ? 185 : isDesktop ? 230 : isTablet ? 240 : 250;
  const topInset = Math.max(horizontalInset, insets.top) + controlsBottom;
  const maxCardWidth = isDesktop ? 460 : isTablet ? 520 : undefined;
  const calculatedWidth = maxCardWidth ? Math.min(width - horizontalInset * 2, maxCardWidth) : width - horizontalInset * 2;
  const cardLeft = (width - calculatedWidth) / 2;
  // Titular grande estilo Google Maps / Uber.
  const etaHeroSize = isDesktop ? 32 : isSmallPhone ? 26 : 29;
  const etaMetaSize = isDesktop ? 13 : 12;
  const etaMainSize = isDesktop ? 20 : isSmallPhone ? 16 : 18;
  const iconBlockSize = isDesktop ? 52 : isSmallPhone ? 42 : 46;
  const paddingHorizontal = isDesktop ? 18 : isSmallPhone ? 14 : 16;
  const paddingVertical = isDesktop ? 16 : isSmallPhone ? 12 : 14;

  // Cada segundo: la cuenta atrás debe bajar a la vista, no a saltos de medio minuto.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 280,
      useNativeDriver: true,
    }).start();
  }, [enterAnim]);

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

  // Reinicia el descarte del aviso cuando cambia el viaje/ruta o vuelven los buses.
  const noticeKey = `${routeName ?? ''}|${boardingStopName ?? ''}`;
  const prevNoticeKey = useRef(noticeKey);
  useEffect(() => {
    if (prevNoticeKey.current !== noticeKey) {
      prevNoticeKey.current = noticeKey;
      setNoBusesDismissed(false);
      // El fade de salida deja enterAnim en 0; restaurarlo evita que la tarjeta
      // reaparezca invisible en un viaje/ruta nuevo.
      enterAnim.setValue(1);
    }
  }, [noticeKey, enterAnim]);

  useEffect(() => {
    if (!noBusesActive) {
      setNoBusesDismissed(false);
      enterAnim.setValue(1);
    }
  }, [noBusesActive, enterAnim]);

  // El aviso "sin buses" solo se muestra mientras no se haya descartado.
  const showNoBusesNotice = noBusesActive && !noBusesDismissed;

  // Se muestra si hay un bus con objetivo de ETA, o si hay un viaje activo sin buses (aviso).
  if (!showNoBusesNotice && (!selectedBusId || !hasStopLocation)) {
    return null;
  }

  const untilStopLabel = boardingStopName ? t('map.untilStop').replace('{stop}', boardingStopName) : null;
  const tripSummaryLabel =
    tripApproxDurationText && alightStopName
      ? t('map.tripSummary').replace('{duration}', tripApproxDurationText).replace('{stop}', alightStopName)
      : null;

  // Color del titular según tráfico (verde/ámbar/rojo); neutro si el backend no envía datos.
  const trafficLevel = eta
    ? getTrafficLevel({
        trafficFactor: eta.trafficFactor,
        durationSeconds: eta.durationSeconds,
        freeFlowDurationSeconds: eta.freeFlowDurationSeconds,
      })
    : null;
  const heroColor = getTrafficColor(trafficLevel, colors.gray900);

  // Cuenta atrás anclada al instante en que el servidor midió: entre recálculos el número baja y la
  // hora de llegada se queda quieta. (Antes se sumaba la duración a `now` y la llegada huía sola.)
  const anchorMs = eta?.anchorMs ?? lastUpdatedAt ?? now;
  const remaining =
    eta && typeof eta.durationSeconds === 'number'
      ? remainingSeconds(eta.durationSeconds, anchorMs, now)
      : null;
  const heroMinutes = remaining !== null ? formatEtaMinutes(remaining) : null;
  const heroText =
    remaining === null
      ? eta?.durationText ?? ''
      : heroMinutes === null
        ? t('eta.arrivingNow')
        : `${heroMinutes} min`;

  const arrivalTime =
    eta && typeof eta.durationSeconds === 'number'
      ? formatArrivalTime(eta.durationSeconds, anchorMs, language)
      : null;

  const confidenceKey = CONFIDENCE_KEY[eta?.source ?? 'estimate'];
  const liveColor = isStale ? AMBER : eta?.source === 'traffic' ? '#34A853' : eta?.source === 'route' ? '#F9AB00' : '#9AA0A6';
  const pulseScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] });
  const pulseOpacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] });

  const animatedCardStyle = {
    opacity: enterAnim,
    transform: [
      {
        translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }),
      },
    ],
  };

  // Bloque de ícono a la izquierda (estilo Uber): representa el bus sin exponer IDs internos.
  const iconBlock = (iconName: React.ComponentProps<typeof Ionicons>['name'], tint: string) => (
    <View
      style={[
        styles.iconBlock,
        {
          width: iconBlockSize,
          height: iconBlockSize,
          borderRadius: 14,
          backgroundColor: `${colors.primary}14`,
        },
      ]}
    >
      <Ionicons name={iconName} size={iconBlockSize * 0.5} color={tint} />
    </View>
  );

  return (
    <Animated.View
      style={[
        styles.etaCard,
        animatedCardStyle,
        {
          backgroundColor: colors.white,
          left: cardLeft,
          width: calculatedWidth,
          top: topInset,
          paddingHorizontal,
          paddingVertical,
          borderColor: `${colors.primary}22`,
        },
      ]}
    >
      {showNoBusesNotice ? (
        <>
          <View style={styles.topRow}>
            {iconBlock('bus-outline', colors.gray500)}
            <View style={styles.topRowText}>
              <Text style={[styles.etaMain, { color: colors.gray900, fontSize: etaMainSize }]}>
                {t('map.noBusesActive')}
              </Text>
              <Text style={[styles.etaMeta, { color: colors.gray600, fontSize: etaMetaSize }]}>
                {t('map.noBusesHint')}
              </Text>
              {tripSummaryLabel ? (
                <Text style={[styles.etaMeta, { color: colors.gray600, fontSize: etaMetaSize }]}>{tripSummaryLabel}</Text>
              ) : null}
            </View>
          </View>
          <TouchableOpacity
            style={[styles.dismissButton, { backgroundColor: colors.primary }]}
            onPress={() => {
              // Anima la salida (fade + leve desplazamiento) antes de desmontar
              // para evitar el parpadeo de una desaparición abrupta.
              Animated.timing(enterAnim, {
                toValue: 0,
                duration: 180,
                useNativeDriver: true,
              }).start(({ finished }) => {
                if (finished) {
                  setNoBusesDismissed(true);
                }
              });
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t('map.noBusesOk')}
          >
            <Text style={[styles.dismissText, { color: colors.white, fontSize: etaMetaSize + 1 }]}>
              {t('map.noBusesOk')}
            </Text>
          </TouchableOpacity>
        </>
      ) : etaLoading ? (
        <View style={styles.topRow}>
          {iconBlock('bus', colors.primary)}
          <View style={styles.topRowText}>
            <Text style={[styles.headline, { color: colors.gray600, fontSize: etaMetaSize }]}>
              {t('map.busArrivalHeadline')}
            </Text>
            <SkeletonBlock width={110} height={etaHeroSize} radius={8} style={{ marginTop: 6 }} />
            <SkeletonBlock width={150} height={etaMetaSize + 2} radius={6} style={{ marginTop: 8 }} />
          </View>
        </View>
      ) : etaError ? (
        <View style={styles.topRow}>
          {iconBlock('alert-circle-outline', AMBER)}
          <View style={styles.topRowText}>
            <Text style={[styles.errorText, { color: colors.gray800, fontSize: etaMainSize - 2 }]}>
              {getFriendlyEtaError(etaError, t)}
            </Text>
            {usageMessage ? (
              <Text style={[styles.usageHint, { color: colors.primary, fontSize: etaMetaSize }]}>
                {t('map.limitReachedHint')}
              </Text>
            ) : onRetry ? (
              <TouchableOpacity
                style={[styles.retryButton, { borderColor: colors.primary }]}
                onPress={onRetry}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t('map.arrivalRetry')}
              >
                <Ionicons name="refresh" size={14} color={colors.primary} />
                <Text style={[styles.retryText, { color: colors.primary, fontSize: etaMetaSize }]}>
                  {t('map.arrivalRetry')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : eta ? (
        <>
          <View style={styles.topRow}>
            {iconBlock('bus', colors.primary)}
            <View style={styles.topRowText}>
              {routeName ? (
                <Text style={[styles.eyebrow, { color: colors.primary, fontSize: etaMetaSize - 1 }]} numberOfLines={1}>
                  {routeName}
                </Text>
              ) : null}
              <Text style={[styles.headline, { color: colors.gray600, fontSize: etaMetaSize }]}>
                {t('map.busArrivalHeadline')}
              </Text>
              <Text style={[styles.etaHero, { color: heroColor, fontSize: etaHeroSize }]}>{heroText}</Text>
              {arrivalTime ? (
                <Text style={[styles.arrivalLine, { color: colors.gray700, fontSize: etaMetaSize + 1 }]}>
                  {t('map.arrivalLabel')} {arrivalTime}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.gray200 }]} />

          {untilStopLabel ? (
            <View style={styles.infoRow}>
              <Ionicons name="location-outline" size={15} color={colors.gray500} />
              <Text style={[styles.infoText, { color: colors.gray700, fontSize: etaMetaSize }]} numberOfLines={1}>
                {untilStopLabel}
              </Text>
            </View>
          ) : null}

          <View style={styles.infoRow}>
            <View style={styles.liveDotWrap}>
              <Animated.View
                style={[
                  styles.liveDotPulse,
                  { backgroundColor: liveColor, opacity: pulseOpacity, transform: [{ scale: pulseScale }] },
                ]}
              />
              <View style={[styles.liveDot, { backgroundColor: liveColor }]} />
            </View>
            <Text style={[styles.infoText, { color: colors.gray600, fontSize: etaMetaSize }]} numberOfLines={1}>
              {isStale ? t('map.arrivalStale') : t(confidenceKey)}
            </Text>
          </View>

          {busPassedStop ? (
            <View style={styles.infoRow}>
              <Ionicons name="alert-circle-outline" size={15} color={AMBER} />
              <Text style={[styles.infoText, { color: AMBER, fontSize: etaMetaSize }]} numberOfLines={2}>
                {t('map.busPassedStop')}
              </Text>
            </View>
          ) : null}

          {alternatives.length > 0 ? (
            <View style={[styles.alternatives, { borderTopColor: colors.gray200 }]}>
              <View style={styles.alternativesHeader}>
                <Ionicons name="swap-horizontal-outline" size={14} color={colors.gray500} />
                <Text style={[styles.alternativesTitle, { color: colors.gray500, fontSize: etaMetaSize }]}>
                  {t('map.alternativesTitle')}
                </Text>
              </View>
              {alternatives.map((alt) => (
                <TouchableOpacity
                  key={alt.id}
                  style={styles.alternativeRow}
                  onPress={() => onSelectAlternative?.(alt.id)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: alt.selected }}
                  accessibilityLabel={`${alt.routeName} · ${alt.approxDurationText}`}
                >
                  <Text
                    style={[
                      styles.alternativeName,
                      { color: alt.selected ? colors.primary : colors.gray700, fontSize: etaMainSize - 3 },
                    ]}
                    numberOfLines={1}
                  >
                    {alt.routeName}
                  </Text>
                  <Text style={[styles.alternativeEta, { color: colors.gray500, fontSize: etaMetaSize }]}>
                    {alt.approxDurationText}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  etaCard: {
    position: 'absolute',
    borderRadius: CARD_BORDER_RADIUS,
    borderWidth: 1,
    borderColor: OVERLAY_BORDER,
    ...FLOAT_SHADOW,
    zIndex: Z_LAYERS.infoPanels,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  topRowText: {
    flex: 1,
  },
  iconBlock: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  headline: {
    fontWeight: '600',
  },
  etaHero: {
    fontWeight: '800',
    marginTop: 2,
    letterSpacing: -0.5,
  },
  arrivalLine: {
    fontWeight: '600',
    marginTop: 2,
  },
  etaMain: {
    fontWeight: '700',
  },
  errorText: {
    fontWeight: '700',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  infoText: {
    fontWeight: '600',
    flex: 1,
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
  dismissButton: {
    alignSelf: 'flex-end',
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 8,
    marginTop: 12,
  },
  dismissText: {
    fontWeight: '700',
  },
  usageHint: {
    fontWeight: '600',
    marginTop: 4,
  },
  etaMeta: {
    fontWeight: '600',
    marginTop: 4,
  },
  alternatives: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  alternativesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  alternativesTitle: {
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  alternativeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 12,
  },
  alternativeName: {
    fontWeight: '600',
    flex: 1,
  },
  alternativeEta: {
    fontWeight: '600',
  },
});
