import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { SkeletonGroup } from '../../../components/ui/Skeletons';
import { formatElapsedShort } from '../utils/time';

interface RouteDetailLiveStatusProps {
  colors: ReturnType<typeof getTheme>;
  count: number;
  lastUpdatedAt: number | null;
  loading: boolean;
  error: Error | null;
  currentTime: Date;
}

/**
 * Estado en vivo de la ruta: número de buses activos y última actualización.
 * Comunica de forma honesta la ausencia de buses o de ubicación reciente; nunca inventa datos.
 */
export default function RouteDetailLiveStatus({
  colors,
  count,
  lastUpdatedAt,
  loading,
  error,
  currentTime,
}: RouteDetailLiveStatusProps) {
  const { t } = useSettings();
  const hasBuses = count > 0;

  const accentColor = error ? colors.gray400 : hasBuses ? colors.primaryText : colors.gray400;
  const iconName = error ? 'cloud-offline-outline' : hasBuses ? 'bus' : 'bus-outline';

  const primaryText = (() => {
    if (error) return t('routes.liveError');
    if (!hasBuses) return t('routes.noActiveBuses');
    if (count === 1) return t('routes.activeBusesOne');
    return t('routes.activeBusesMany').replace('{count}', String(count));
  })();

  const secondaryText = (() => {
    if (error || !hasBuses) return null;
    if (!lastUpdatedAt) return t('routes.lastLocationUnavailable');
    return t('routes.lastUpdated').replace('{time}', formatElapsedShort(lastUpdatedAt, currentTime));
  })();

  if (loading) {
    return (
      <SkeletonGroup style={[styles.container, { backgroundColor: colors.white, borderColor: colors.gray200 }]}>
        <SkeletonBlock width={36} height={36} radius={18} />
        <View style={[styles.textWrap, { gap: 6 }]}>
          <SkeletonBlock width="30%" height={11} />
          <SkeletonBlock width="60%" height={15} />
        </View>
      </SkeletonGroup>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.white, borderColor: colors.gray200 }]}>
      <View style={[styles.iconWrap, { backgroundColor: `${accentColor}18` }]}>
        <Ionicons name={iconName as keyof typeof Ionicons.glyphMap} size={18} color={accentColor} />
      </View>

      <View style={styles.textWrap}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.gray500 }]}>{t('routes.liveTitle')}</Text>
          {hasBuses && !error ? <View style={[styles.liveDot, { backgroundColor: colors.accent }]} /> : null}
        </View>
        <Text style={[styles.primary, { color: colors.gray800 }]} numberOfLines={1}>
          {primaryText}
        </Text>
        {secondaryText ? (
          <Text style={[styles.secondary, { color: colors.gray500 }]} numberOfLines={1}>
            {secondaryText}
          </Text>
        ) : null}
      </View>

      {hasBuses && !error ? (
        <View style={[styles.countBadge, { backgroundColor: `${colors.primary}18` }]}>
          <Text style={[styles.countText, { color: colors.primaryText }]}>{count}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: CommonStyles.spacing.sm,
    paddingHorizontal: CommonStyles.spacing.md,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    gap: CommonStyles.spacing.sm,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  primary: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 1,
  },
  secondary: {
    fontSize: 12,
    marginTop: 1,
  },
  countBadge: {
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  countText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
