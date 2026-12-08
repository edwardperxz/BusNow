import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { CommonStyles, getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { SkeletonGroup } from '../../../components/ui/Skeletons';
import { getRouteSchedules } from '../../../services/supabaseTransport';
import { formatDepartureTime, getNextDepartureIndex, parseDirection } from '../utils/schedules';

interface RouteSchedulesCardProps {
  colors: ReturnType<typeof getTheme>;
  routeId: string;
  currentTime: Date;
}

/** Horarios de SALIDA por sentido, con la próxima resaltada. No son horas de paso por parada. */
export default function RouteSchedulesCard({ colors, routeId, currentTime }: RouteSchedulesCardProps) {
  const { t, language } = useSettings();
  const { data, isLoading, isError, isPaused, refetch } = useQuery({
    queryKey: ['route-schedules', routeId],
    queryFn: () => getRouteSchedules(routeId),
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
  });

  const directionLabel = (direction: string) => {
    const parsed = parseDirection(direction);
    return parsed ? `${parsed.from} → ${parsed.to}` : direction;
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
      <Text style={[styles.title, { color: colors.gray500 }]}>{t('routes.schedulesTitle')}</Text>
      {isLoading ? (
        <SkeletonGroup style={{ gap: 8 }}>
          <SkeletonBlock width="60%" height={14} />
          <SkeletonBlock width="40%" height={12} />
          <View style={styles.times}>
            {[0, 1, 2, 3, 4].map((index) => (
              <SkeletonBlock key={index} width={68} height={26} radius={999} />
            ))}
          </View>
        </SkeletonGroup>
      ) : (isError || isPaused) && !data ? (
        <View style={styles.errorRow}>
          <Text style={[styles.message, styles.errorText, { color: colors.gray600 }]}>
            {t('routes.schedulesError')}
          </Text>
          <Pressable onPress={() => void refetch()} accessibilityRole="button" hitSlop={10}>
            <Text style={[styles.retry, { color: colors.primaryText }]}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : !data || data.length === 0 ? (
        <Text style={[styles.message, { color: colors.gray500 }]}>{t('routes.noSchedule')}</Text>
      ) : (
        data.map((schedule) => {
          const nextIndex = getNextDepartureIndex(schedule.departureTimes, currentTime);
          return (
            <View key={schedule.id} style={styles.direction}>
              <Text style={[styles.directionName, { color: colors.gray900 }]}>
                {directionLabel(schedule.direction)}
              </Text>
              <Text style={[styles.message, { color: colors.gray600 }]}>
                {nextIndex >= 0
                  ? t('routes.nextDeparture').replace(
                      '{time}',
                      formatDepartureTime(schedule.departureTimes[nextIndex], language)
                    )
                  : t('routes.noMoreDepartures')}
              </Text>
              <View style={styles.times}>
                {schedule.departureTimes.map((time, index) => {
                  const isNext = index === nextIndex;
                  const isPast = nextIndex === -1 || index < nextIndex;
                  return (
                    <View
                      key={time}
                      style={[styles.time, { backgroundColor: isNext ? colors.primary : colors.gray100 }]}
                    >
                      <Text
                        style={[
                          styles.timeText,
                          { color: isNext ? colors.onPrimary : isPast ? colors.gray400 : colors.gray800 },
                        ]}
                      >
                        {formatDepartureTime(time, language)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })
      )}
      {data && data.length > 0 ? (
        <Text style={[styles.note, { color: colors.gray500 }]}>{t('routes.schedulesNote')}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    padding: CommonStyles.spacing.md,
    marginBottom: CommonStyles.spacing.sm,
    gap: CommonStyles.spacing.sm,
  },
  title: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  message: { fontSize: 13 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  errorText: { flex: 1 },
  retry: { fontSize: 13, fontWeight: '700' },
  direction: { gap: 4 },
  directionName: { fontSize: 14, fontWeight: '700' },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  time: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  timeText: { fontSize: 12, fontWeight: '600' },
  note: { fontSize: 11 },
});
