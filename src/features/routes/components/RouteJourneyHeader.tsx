import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getTheme } from '../../../styles/colors';
import { radius, spacing, type } from '../../../styles/tokens';
import { useSettings } from '../../../context/SettingsContext';

interface RouteJourneyHeaderProps {
  colors: ReturnType<typeof getTheme>;
  origin: string;
  destination: string;
  stopCount: number;
}

/** Resumen del recorrido dentro de la cabecera: de dónde sale, a dónde llega y cuántas paradas. */
export default function RouteJourneyHeader({ colors, origin, destination, stopCount }: RouteJourneyHeaderProps) {
  const { t } = useSettings();

  return (
    <View style={[styles.container, { backgroundColor: colors.headerControl }]}>
      <View style={styles.places}>
        <Text style={[type.bodyStrong, { color: colors.onHeader }]} numberOfLines={1}>
          {origin || t('routes.stopOrigin')}
        </Text>
        <View style={styles.destination}>
          <Ionicons name="arrow-forward" size={14} color={colors.accent} />
          <Text style={[type.bodyStrong, styles.flex, { color: colors.onHeader }]} numberOfLines={1}>
            {destination || t('routes.stopDestination')}
          </Text>
        </View>
      </View>
      <Text style={[type.overline, { color: colors.onHeaderMuted }]}>
        {t('routes.stopCount').replace('{count}', String(stopCount))}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    paddingVertical: spacing.sm,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  places: { flex: 1 },
  destination: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
