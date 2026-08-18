import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';

interface RouteJourneyHeaderProps {
  colors: ReturnType<typeof getTheme>;
  origin: string;
  destination: string;
  stopCount: number;
  accentColor: string;
}

/**
 * Muestra el recorrido de la ruta de forma visual y compacta:
 *   Origen ═══► Destino
 *   con contador de paradas.
 */
export default function RouteJourneyHeader({
  colors,
  origin,
  destination,
  stopCount,
  accentColor,
}: RouteJourneyHeaderProps) {
  const { t } = useSettings();

  return (
    <View style={[styles.container, { backgroundColor: colors.white, borderColor: colors.gray100 }]}>
      {/* Línea de recorrido */}
      <View style={styles.journeyRow}>
        <View style={[styles.endpoint, { backgroundColor: accentColor }]}>
          <Ionicons name="navigate" size={14} color={colors.white} />
        </View>

        <View style={styles.lineContainer}>
          <Text style={[styles.stopName, { color: colors.gray800 }]} numberOfLines={1}>
            {origin || t('routes.stopOrigin')}
          </Text>
        </View>

        <View style={styles.arrowContainer}>
          <View style={[styles.arrowLine, { backgroundColor: `${accentColor}60` }]} />
          <Ionicons name="arrow-forward" size={16} color={accentColor} />
          <View style={[styles.arrowLine, { backgroundColor: `${accentColor}60` }]} />
        </View>

        <View style={styles.lineContainer}>
          <Text style={[styles.stopName, { color: colors.gray800 }]} numberOfLines={1}>
            {destination || t('routes.stopDestination')}
          </Text>
        </View>

        <View style={[styles.endpoint, { backgroundColor: colors.error }]}>
          <Ionicons name="flag" size={14} color={colors.white} />
        </View>
      </View>

      {/* Info de paradas */}
      <View style={styles.infoRow}>
        <View style={[styles.infoChip, { backgroundColor: `${accentColor}12` }]}>
          <Ionicons name="location-outline" size={14} color={accentColor} />
          <Text style={[styles.infoChipText, { color: accentColor }]}>
            {t('routes.stopCount').replace('{count}', String(stopCount))}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: CommonStyles.spacing.md,
    paddingVertical: CommonStyles.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: CommonStyles.spacing.sm,
  },
  journeyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CommonStyles.spacing.xs,
  },
  endpoint: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  lineContainer: {
    flex: 1,
    minWidth: 0,
  },
  stopName: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  arrowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
    flexShrink: 0,
    paddingHorizontal: 2,
  },
  arrowLine: {
    flex: 1,
    height: 2,
    borderRadius: 1,
    minWidth: 8,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  infoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  infoChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
