import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Brand, getRouteColor, getTheme } from '../../../styles/colors';
import { elevation, radius, spacing, type } from '../../../styles/tokens';
import { useSettings } from '../../../context/SettingsContext';
import { RouteItem } from '../types';
import { getRouteStatusColor } from '../utils/status';

interface RouteCardProps {
  route: RouteItem;
  index: number;
  colors: ReturnType<typeof getTheme>;
  onPress: (routeId: string) => void;
  /** Ruta abierta en el panel de detalle (vista lista + detalle de la web ancha). */
  selected?: boolean;
}

function RouteCard({ route, index, colors, onPress, selected = false }: RouteCardProps) {
  const { t } = useSettings();
  const accent = getRouteColor(index + 1, colors);
  const statusColor = getRouteStatusColor(route.status, colors);
  const fare = route.fareGeneral || route.fare;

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
      style={({ pressed }) => [
        styles.card,
        elevation.card,
        {
          backgroundColor: selected ? colors.primarySoft : colors.surface,
          borderColor: pressed || selected ? accent : colors.border,
          borderWidth: selected ? 2 : undefined,
        },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${route.name}. ${route.origin} - ${route.destination}. ${statusText}`}
    >
      <View style={styles.top}>
        {/* Letrero de destino: el código de la ruta como se lee al frente del bus. */}
        <View style={[styles.sign, { backgroundColor: Brand.green800 }]}>
          {route.code ? (
            <Text style={styles.signText} numberOfLines={1} adjustsFontSizeToFit>
              {route.code}
            </Text>
          ) : (
            <Ionicons name="bus" size={22} color={Brand.amber300} />
          )}
        </View>
        <View style={styles.flex}>
          <Text style={[type.heading, { color: colors.text }]} numberOfLines={2}>
            {route.name}
          </Text>
          <View style={styles.status}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[type.caption, { color: colors.textMuted }]}>{statusText}</Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.gray400} />
      </View>

      {route.origin || route.destination ? (
        <View style={styles.journey}>
          <View style={styles.rail}>
            <View style={[styles.stop, { backgroundColor: accent }]} />
            <View style={[styles.line, { backgroundColor: accent }]} />
            <View style={[styles.stop, { borderColor: accent, borderWidth: 3 }]} />
          </View>
          <View style={styles.places}>
            <Text style={[type.caption, { color: colors.text }]} numberOfLines={1}>
              {route.origin || t('routes.stopOrigin')}
            </Text>
            <Text style={[type.caption, { color: colors.text }]} numberOfLines={1}>
              {route.destination || t('routes.stopDestination')}
            </Text>
          </View>
        </View>
      ) : null}

      {fare || route.fareStudent ? (
        <View style={[styles.fares, { borderTopColor: colors.border }]}>
          {fare ? <Fare label={t('routes.general')} value={fare} colors={colors} /> : null}
          {route.fareStudent ? <Fare label={t('routes.student')} value={route.fareStudent} colors={colors} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

function Fare({ label, value, colors }: { label: string; value: string; colors: ReturnType<typeof getTheme> }) {
  return (
    <View style={styles.fare}>
      <Text style={[type.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.fareValue, { color: colors.primaryText }]}>{value}</Text>
    </View>
  );
}

export default React.memo(RouteCard);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { flex: 1, borderRadius: radius.lg, borderWidth: 1, padding: spacing.md, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sign: {
    minWidth: 52,
    maxWidth: 84,
    height: 48,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signText: { ...type.title, color: Brand.amber300 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  journey: { flexDirection: 'row', gap: 12 },
  rail: { width: 12, alignItems: 'center', paddingVertical: 3 },
  stop: { width: 12, height: 12, borderRadius: 6 },
  line: { flex: 1, width: 3, minHeight: 10 },
  places: { flex: 1, justifyContent: 'space-between', gap: spacing.sm },
  fares: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, borderTopWidth: 1, paddingTop: 12 },
  fare: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  fareValue: { ...type.title, fontSize: 20, lineHeight: 26 },
});
