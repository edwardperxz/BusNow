import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { RouteData, RouteStop } from '../types';
import { getNextTimes, getTimeStatus } from '../utils/time';
import StopEtaRow from './StopEtaRow';

interface RouteStopsListProps {
  colors: ReturnType<typeof getTheme>;
  route: RouteData;
  selectedStop: string | null;
  setSelectedStop: (stopId: string | null) => void;
  currentTime: Date;
  /** Bus en tiempo real para calcular el ETA a la parada seleccionada (null si no hay). */
  primaryBusId?: string | null;
  /** Parada de abordaje resaltada (p. ej. proveniente del buscador). */
  highlightedStopId?: string | null;
  /** Nodo opcional que se renderiza sobre la lista (estado en vivo). */
  header?: React.ReactNode;
}

export default function RouteStopsList({
  colors,
  route,
  selectedStop,
  setSelectedStop,
  currentTime,
  primaryBusId = null,
  highlightedStopId = null,
  header,
}: RouteStopsListProps) {
  const { t } = useSettings();

  const orderedStops = useMemo(
    () => [...route.stops].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [route.stops]
  );

  const getTimeColor = (status: string) => {
    switch (status) {
      case 'passed':
        return colors.gray400;
      case 'arriving':
        return colors.error;
      case 'soon':
        return colors.accent;
      default:
        return colors.primary;
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.gray100 }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {header}

      {orderedStops.map((stop: RouteStop, index) => {
        const isFirst = index === 0;
        const isLast = index === orderedStops.length - 1;
        const hasSchedule = Boolean(stop.time && stop.time.trim());
        const timeStatus = hasSchedule ? getTimeStatus(stop.time, currentTime) : null;
        const isSelected = selectedStop === stop.id;
        const isHighlighted = highlightedStopId === stop.id;

        return (
          <TouchableOpacity
            key={stop.id}
            style={[
              styles.stopItem,
              { backgroundColor: colors.white },
              isHighlighted && {
                backgroundColor: `${colors.primary}08`,
                borderColor: colors.primary,
                borderWidth: 1.5,
              },
            ]}
            onPress={() => setSelectedStop(isSelected ? null : stop.id)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${stop.name}`}
          >
            <View style={styles.stopRow}>
              {/* Línea de tiempo visual */}
              <View style={styles.timelineColumn}>
                {isFirst ? (
                  <View style={[styles.originCircle, { backgroundColor: colors.primary }]}>
                    <Ionicons name="navigate" size={14} color={colors.white} />
                  </View>
                ) : isLast ? (
                  <View style={[styles.destCircle, { backgroundColor: colors.error }]}>
                    <Ionicons name="flag" size={12} color={colors.white} />
                  </View>
                ) : (
                  <View style={[styles.dot, { borderColor: colors.gray300, backgroundColor: colors.white }]} />
                )}
                {!isLast && (
                  <View style={[styles.connector, { backgroundColor: colors.gray200 }]} />
                )}
              </View>

              {/* Información de la parada */}
              <View style={styles.stopInfo}>
                <Text
                  style={[
                    styles.stopName,
                    { color: colors.gray800 },
                    (isFirst || isLast) && { fontWeight: '600' },
                  ]}
                  numberOfLines={1}
                >
                  {stop.name || t('routes.unknownStop')}
                </Text>
                {isHighlighted && (
                  <View style={[styles.boardingTag, { backgroundColor: `${colors.primary}15` }]}>
                    <Ionicons name="person-outline" size={10} color={colors.primary} />
                    <Text style={[styles.boardingTagText, { color: colors.primary }]}>
                      {t('routes.boardingStop')}
                    </Text>
                  </View>
                )}
              </View>

              {/* Hora / Chevron */}
              <View style={styles.timeColumn}>
                {hasSchedule && timeStatus ? (
                  <Text style={[styles.stopTime, { color: getTimeColor(timeStatus.status) }]}>
                    {timeStatus.text}
                  </Text>
                ) : (
                  <Ionicons
                    name={isSelected ? 'chevron-up' : 'chevron-forward'}
                    size={18}
                    color={colors.gray400}
                  />
                )}
              </View>
            </View>

            {/* Contenido expandido al tocar */}
            {isSelected && (
              <View style={[styles.expanded, { borderTopColor: colors.gray200 }]}>
                {hasSchedule ? (
                  <View style={styles.scheduleInfo}>
                    <Text style={[styles.expandedLabel, { color: colors.gray500 }]}>
                      {t('routes.nextDepartures')}
                    </Text>
                    <Text style={[styles.expandedTimes, { color: colors.gray800 }]}>
                      {stop.time}
                    </Text>
                    <Text style={[styles.expandedMuted, { color: colors.gray400 }]}>
                      {t('routes.alsoAt')} {getNextTimes(stop.time)}
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.expandedMuted, { color: colors.gray500 }]}>
                    {t('routes.noSchedule')}
                  </Text>
                )}

                <StopEtaRow
                  colors={colors}
                  busId={primaryBusId}
                  stopCoordinates={stop.coordinates}
                />
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: CommonStyles.spacing.md,
    paddingBottom: CommonStyles.spacing.md,
  },
  stopItem: {
    borderRadius: 12,
    marginBottom: 4,
    paddingHorizontal: CommonStyles.spacing.md,
    paddingVertical: CommonStyles.spacing.sm,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CommonStyles.spacing.sm,
  },
  timelineColumn: {
    alignItems: 'center',
    width: 28,
    position: 'relative',
  },
  originCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  destCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  connector: {
    width: 2,
    height: 28,
    borderRadius: 1,
    marginTop: 2,
  },
  stopInfo: {
    flex: 1,
    gap: 4,
    paddingVertical: 4,
  },
  stopName: {
    ...CommonStyles.typography.bodyMedium,
    lineHeight: 20,
  },
  boardingTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  boardingTagText: {
    fontSize: 10,
    fontWeight: '600',
  },
  timeColumn: {
    alignItems: 'flex-end',
    minWidth: 28,
  },
  stopTime: {
    fontSize: 13,
    fontWeight: '600',
  },
  expanded: {
    marginTop: CommonStyles.spacing.sm,
    paddingTop: CommonStyles.spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginLeft: 28,
  },
  scheduleInfo: {
    gap: 2,
    marginBottom: CommonStyles.spacing.xs,
  },
  expandedLabel: {
    ...CommonStyles.typography.caption,
  },
  expandedTimes: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111',
  },
  expandedMuted: {
    fontSize: 12,
    fontStyle: 'italic',
  },
});
