import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';
import { MapFloatingPanel, MapOverlayContainer } from '../../../components/map/MapOverlay';
import { getEdgeMargin, MIN_TOUCH_SIZE, OVERLAY_BORDER } from '../../../theme/mapOverlayStyles';
import { withAlpha } from '../utils/colorAlpha';
import { TRIP_CARD_COLLAPSED_HEIGHT } from '../utils/mapOverlayLayout';
import type { TripLegView } from '../trip/tripLegLabels';
import TripSheetEtaHeader, {
  hasEtaContent,
  type EtaAlternative,
  type TripSheetEtaHeaderProps,
} from './TripSheetEtaHeader';

/** Todo lo del ETA salvo lo que la tarjeta ya sabe (tema y resumen del viaje). */
type EtaProps = Omit<TripSheetEtaHeaderProps, 'colors' | 'summaryText'>;

interface TripSheetCardProps {
  colors: ReturnType<typeof getTheme>;
  /** Destino elegido, o nombre de la ruta que se está explorando. */
  title: string;
  /** Bus que hay que tomar, o terminales de la ruta explorada. */
  subtitle?: string | null;
  /** Dónde subir y dónde bajar, a la vista sin desplegar nada. */
  steps?: Array<{ text: string; onPress: () => void }>;
  /** Solo sin permiso de ubicación: de dónde sale el viaje y cómo activarla. */
  locationAction?: { text: string; actionLabel: string; onPress: () => void } | null;
  /** Estado del tiempo de llegada; se pinta como cabecera de esta misma tarjeta. */
  eta: EtaProps;
  /** Acción bajo el tiempo de llegada (aviso "tu bus está cerca"). */
  etaFooter?: React.ReactNode;
  /** Resumen del viaje ya formateado; null en exploración sin viaje. */
  summaryText: string | null;
  legs: TripLegView[];
  /** Tramo resaltado; se sincroniza en ambos sentidos con el trazado del mapa. */
  selectedLegId: string | null;
  onSelectLeg: (legId: string) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  /** Borra búsqueda y trazado por completo. */
  onClearTrip: () => void;
  /** Rutas alternativas; se listan al final de la línea de tiempo. */
  alternatives?: EtaAlternative[];
  onSelectAlternative?: (id: string) => void;
  /**
   * Distancia al borde inferior. La pantalla del mapa la calcula con la altura visible del sheet
   * del buscador, que sube y baja: sin esto la tarjeta queda debajo del buscador.
   */
  bottomOffset: number;
  /** Alto máximo en el hueco que queda entre la columna de controles y el buscador. */
  maxHeight: number;
  /**
   * El reparto no encontró hueco ni para la tarjeta colapsada (pantallas muy bajas, típicamente
   * apaisadas): la tarjeta se estrecha para convivir con la columna de controles en lugar de
   * pintarse encima.
   */
  compactWidth?: boolean;
  /** Panel lateral fijo (escritorio web): anclado arriba y a todo el ancho de su columna. */
  docked?: boolean;
}

/**
 * Única tarjeta inferior del mapa: cuándo llega el bus y qué recorrido hay que hacer, al estilo de
 * Google Maps. Antes eran dos tarjetas flotantes independientes (ETA arriba, itinerario abajo) que
 * se repartían la columna vertical y acababan solapándose en cuanto una crecía; fundirlas elimina
 * ese reparto y, con él, esa clase de fallos.
 */
function TripSheetCard({
  colors,
  title,
  subtitle,
  steps = [],
  locationAction,
  eta,
  etaFooter,
  summaryText,
  legs,
  selectedLegId,
  onSelectLeg,
  expanded,
  onToggleExpanded,
  onClearTrip,
  alternatives = [],
  onSelectAlternative,
  bottomOffset,
  maxHeight,
  compactWidth = false,
  docked = false,
}: TripSheetCardProps) {
  const { t } = useSettings();
  const { isSmallPhone, isTablet, isDesktop } = useResponsiveLayout();
  const scrollRef = useRef<ScrollView>(null);
  const rowOffsetsRef = useRef<Record<string, number>>({});
  const timelineOffsetRef = useRef(0);
  // Alto real del título: el resto de la tarjeta se desplaza dentro de lo que queda.
  const [titleHeight, setTitleHeight] = useState(0);

  const handleTitleLayout = useCallback((event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setTitleHeight((current) => (current === height ? current : height));
  }, []);

  const edgeMargin = getEdgeMargin(isDesktop, isTablet, isSmallPhone);
  // En móvil la tarjeta ocupa el ancho útil completo: con un `maxWidth` fijo y sin `right`, el
  // contenedor absoluto se encogía al ancho del texto y quedaba una columna estrecha en la esquina,
  // con los tramos partidos en dos líneas. En tablet/escritorio sí se topa, que ahí una tarjeta de
  // 700 px de ancho para una lista de tramos no se lee bien.
  const pick = <T,>(desktop: T, tablet: T, phone: T): T =>
    isDesktop ? desktop : isTablet ? tablet : phone;
  const maxWidth = docked ? undefined : compactWidth ? pick(380, 340, 300) : pick<number | undefined>(440, 420, undefined);

  // Tope duro de la tarjeta entera; nunca por debajo de la altura colapsada, que el reparto reserva.
  const cardMaxHeight = Math.max(maxHeight, TRIP_CARD_COLLAPSED_HEIGHT);
  const hasTimeline = legs.length > 0 || alternatives.length > 0;
  const isExpanded = expanded && hasTimeline;

  // Selección hecha desde el MAPA: la fila correspondiente se trae a la vista.
  useEffect(() => {
    if (!selectedLegId) {
      return;
    }
    const offset = rowOffsetsRef.current[selectedLegId];
    if (typeof offset === 'number') {
      scrollRef.current?.scrollTo({
        y: Math.max(0, timelineOffsetRef.current + offset - 12),
        animated: true,
      });
    }
  }, [selectedLegId]);

  return (
    <MapOverlayContainer
      zone={docked ? 'top-left' : 'bottom-left'}
      topOffset={docked ? edgeMargin : undefined}
      bottomOffset={docked ? undefined : bottomOffset}
      // La zona abarca todo el ancho: sin `box-none` se tragaría los gestos del mapa a los lados de
      // la tarjeta en tablet/escritorio, donde el panel sí se topa antes del borde.
      style={{ left: edgeMargin, right: edgeMargin, pointerEvents: 'box-none' }}
    >
      <MapFloatingPanel
        padding={0}
        maxWidth={maxWidth}
        backgroundColor={colors.white}
        style={[styles.panel, { maxHeight: cardMaxHeight }]}
      >
        <View style={styles.header} onLayout={handleTitleLayout}>
          <View style={styles.headerMain}>
            <Text style={[styles.title, { color: colors.gray900 }]} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={[styles.subtitle, { color: colors.gray600 }]} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={onClearTrip}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t('map.clearTrip')}
          >
            <Ionicons name="close" size={20} color={colors.gray600} />
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scrollRef}
          style={{ maxHeight: Math.max(0, cardMaxHeight - titleHeight) }}
          showsVerticalScrollIndicator={false}
        >
          {hasEtaContent(eta) || summaryText ? (
            <View style={styles.body}>
              <TripSheetEtaHeader {...eta} colors={colors} summaryText={summaryText} />
            </View>
          ) : null}

          {steps.length > 0 && !isExpanded ? (
            <View style={styles.body}>
              {steps.map((step) => (
                <TouchableOpacity
                  key={step.text}
                  style={styles.step}
                  onPress={step.onPress}
                  accessibilityRole="button"
                >
                  <View style={[styles.stepDot, { backgroundColor: colors.primary }]} />
                  <Text style={[styles.stepText, { color: colors.gray800 }]} numberOfLines={2}>
                    {step.text}
                  </Text>
                  <Ionicons name="locate-outline" size={16} color={colors.primaryText} />
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          {etaFooter ? <View style={styles.body}>{etaFooter}</View> : null}

          {locationAction ? (
            <TouchableOpacity style={styles.body} onPress={locationAction.onPress} accessibilityRole="button">
              <Text style={[styles.subtitle, { color: colors.gray600 }]}>
                {locationAction.text}
                <Text style={{ color: colors.primaryText, fontWeight: '700' }}> · {locationAction.actionLabel}</Text>
              </Text>
            </TouchableOpacity>
          ) : null}

          {hasTimeline ? (
            <TouchableOpacity
              style={styles.detailsButton}
              onPress={onToggleExpanded}
              accessibilityRole="button"
              accessibilityState={{ expanded: isExpanded }}
            >
              <Text style={[styles.detailsText, { color: colors.primaryText }]}>
                {isExpanded ? t('map.hideTripDetails') : t('map.showTripDetails')}
              </Text>
              <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primaryText} />
            </TouchableOpacity>
          ) : null}

          {isExpanded ? (
          <View
            style={styles.timeline}
            onLayout={(event) => {
              timelineOffsetRef.current = event.nativeEvent.layout.y;
            }}
          >
            {legs.map((leg, index) => {
              const isSelected = leg.id === selectedLegId;
              return (
                <TouchableOpacity
                  key={leg.id}
                  onLayout={(event) => {
                    rowOffsetsRef.current[leg.id] = event.nativeEvent.layout.y;
                  }}
                  onPress={() => onSelectLeg(leg.id)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={leg.accessibilityLabel}
                  style={[
                    styles.row,
                    isSelected && {
                      backgroundColor: withAlpha(leg.color, 0.12),
                      borderColor: leg.color,
                    },
                  ]}
                >
                  <View style={styles.rail}>
                    <View style={[styles.railDot, { backgroundColor: leg.color }]}>
                      <Ionicons name={leg.iconName} size={12} color={colors.onPrimary} />
                    </View>
                    {index < legs.length - 1 ? (
                      <View
                        style={[styles.railLine, { backgroundColor: withAlpha(leg.color, 0.35) }]}
                      />
                    ) : null}
                  </View>

                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.gray900 }]} numberOfLines={1}>
                      {leg.title}
                    </Text>
                    <Text style={[styles.rowSubtitle, { color: colors.gray600 }]} numberOfLines={2}>
                      {leg.subtitle}
                    </Text>
                    <Text style={[styles.rowMeta, { color: colors.gray500 }]} numberOfLines={1}>
                      {leg.distanceText ? `${leg.durationText} · ${leg.distanceText}` : leg.durationText}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            {alternatives.length > 0 ? (
              <View style={[styles.alternatives, { borderTopColor: OVERLAY_BORDER }]}>
                <Text style={[styles.alternativesTitle, { color: colors.gray500 }]}>
                  {t('map.alternativesTitle')}
                </Text>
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
                        { color: alt.selected ? colors.primaryText : colors.gray700 },
                      ]}
                      numberOfLines={1}
                    >
                      {alt.routeName}
                    </Text>
                    <Text style={[styles.alternativeEta, { color: colors.gray500 }]}>
                      {alt.approxDurationText}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </View>
          ) : null}
        </ScrollView>
      </MapFloatingPanel>
    </MapOverlayContainer>
  );
}

/**
 * Memorizada: mientras el trazado se dibuja en el mapa, la pantalla se re-renderiza varias veces por
 * segundo y esta tarjeta no cambia en ninguna de ellas. Sin esto, la lista entera (con su ScrollView
 * y una fila por tramo) se repintaba en cada paso de la animación.
 */
export default React.memo(TripSheetCard);

const styles = StyleSheet.create({
  // Con padding 0 las filas llegan al borde: hay que recortarlas al radio del panel.
  panel: {
    overflow: 'hidden',
    // El contenedor de zona alinea a la izquierda; sin esto el panel se queda con el ancho de su
    // texto más largo en vez de con el ancho útil que le reservan `left`/`right`.
    alignSelf: 'stretch',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    paddingLeft: 14,
    paddingRight: 6,
    paddingTop: 10,
    paddingBottom: 8,
  },
  headerMain: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  body: {
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 36,
  },
  stepDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  stepText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  detailsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: MIN_TOUCH_SIZE,
  },
  detailsText: {
    fontSize: 13,
    fontWeight: '700',
  },
  iconButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
  },
  timeline: {
    paddingHorizontal: 10,
    paddingBottom: 10,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    minHeight: MIN_TOUCH_SIZE,
  },
  rail: {
    width: 22,
    alignItems: 'center',
  },
  railDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railLine: {
    flex: 1,
    width: 2,
    marginTop: 2,
    borderRadius: 1,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  rowMeta: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  alternatives: {
    marginTop: 6,
    paddingTop: 8,
    paddingHorizontal: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  alternativesTitle: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  alternativeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: MIN_TOUCH_SIZE - 8,
  },
  alternativeName: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  alternativeEta: {
    fontSize: 12,
    fontWeight: '600',
  },
});
