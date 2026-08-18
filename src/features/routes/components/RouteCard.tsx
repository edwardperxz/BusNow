import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getRouteColor, getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { RouteItem } from '../types';
import { getRouteStatusColor } from '../utils/status';

interface RouteCardProps {
  route: RouteItem;
  index: number;
  colors: ReturnType<typeof getTheme>;
  onPress: (routeId: string) => void;
}

export default function RouteCard({ route, index, colors, onPress }: RouteCardProps) {
  const { t } = useSettings();
  const accent = getRouteColor(index + 1);
  const statusColor = getRouteStatusColor(route.status, colors);

  const statusText =
    route.status === 'active'
      ? t('routes.statusActive')
      : route.status === 'limited'
        ? t('routes.statusLimited')
        : route.status === 'maintenance'
          ? t('routes.statusMaintenance')
          : t('routes.statusUnknown');

  return (
    <Pressable
      onPress={() => onPress(route.id)}
      android_ripple={{ color: `${accent}15`, borderless: false }}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.white,
          borderColor: `${accent}20`,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${route.name}. ${route.origin} a ${route.destination}`}
    >
      {/* Línea de acento lateral */}
      <View style={[styles.accentBar, { backgroundColor: accent }]} />

      <View style={styles.content}>
        {/* Encabezado: nombre + estado */}
        <View style={styles.header}>
          <Text style={[styles.routeName, { color: colors.gray900 }]} numberOfLines={1}>
            {route.name}
          </Text>

          <View style={[styles.statusBadge, { backgroundColor: `${statusColor}15` }]}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.statusText, { color: statusColor }]} numberOfLines={1}>
              {statusText}
            </Text>
          </View>
        </View>

        {/* Tarifas: general y estudiante (solo si existen) */}
        {(route.fareGeneral || route.fareStudent || route.fare) ? (
          <View style={styles.faresRow}>
            {(route.fareGeneral || route.fare) && (
              <View style={[styles.fareBadge, { backgroundColor: `${accent}12` }]}>
                <Ionicons name="cash-outline" size={16} color={accent} />
                <View style={styles.fareTexts}>
                  <Text style={[styles.fareLabel, { color: colors.gray500 }]}>{t('routes.general')}</Text>
                  <Text style={[styles.fareValue, { color: colors.gray900 }]}>
                    {route.fareGeneral || route.fare}
                  </Text>
                </View>
              </View>
            )}

            {route.fareStudent && (
              <View style={[styles.fareBadge, { backgroundColor: `${colors.primary}12` }]}>
                <Ionicons name="school-outline" size={16} color={colors.primary} />
                <View style={styles.fareTexts}>
                  <Text style={[styles.fareLabel, { color: colors.gray500 }]}>{t('routes.student')}</Text>
                  <Text style={[styles.fareValue, { color: colors.gray900 }]}>
                    {route.fareStudent}
                  </Text>
                </View>
              </View>
            )}
          </View>
        ) : null}

        {/* Chevron de navegación */}
        <View style={styles.chevronRow}>
          <Text style={[styles.chevronText, { color: colors.gray400 }]}>{t('routes.viewDetail')}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.gray400} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderRadius: 14,
    marginBottom: CommonStyles.spacing.sm,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  accentBar: {
    width: 4,
    alignSelf: 'stretch',
  },
  content: {
    flex: 1,
    padding: CommonStyles.spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: CommonStyles.spacing.sm,
  },
  routeName: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 22,
    flex: 1,
    marginRight: CommonStyles.spacing.sm,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    gap: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  faresRow: {
    flexDirection: 'row',
    gap: CommonStyles.spacing.sm,
  },
  fareBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  fareTexts: {
    flex: 1,
  },
  fareLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  fareValue: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 1,
  },
  chevronRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: CommonStyles.spacing.sm,
  },
  chevronText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
