import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CommonStyles, getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { SkeletonGroup } from '../../../components/ui/Skeletons';
import { useActiveIncidents } from '../hooks/useActiveIncidents';
import IncidentList from './IncidentList';

interface RouteIncidentsCardProps {
  colors: ReturnType<typeof getTheme>;
  routeId: string;
}

/** Incidentes activos de una ruta, con sus estados de carga, vacío y error. */
export default function RouteIncidentsCard({ colors, routeId }: RouteIncidentsCardProps) {
  const { t } = useSettings();
  const { incidents, loading, failed, refetch } = useActiveIncidents(routeId);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
      <Text style={[styles.title, { color: colors.gray500 }]}>{t('incidents.title')}</Text>
      {loading ? (
        <SkeletonGroup label={t('incidents.loading')} style={{ gap: 8 }}>
          <SkeletonBlock width="80%" height={13} />
          <SkeletonBlock width="55%" height={13} />
        </SkeletonGroup>
      ) : failed ? (
        <View style={styles.errorRow}>
          <Text style={[styles.message, styles.errorText, { color: colors.gray600 }]}>
            {t('incidents.error')}
          </Text>
          <Pressable onPress={refetch} accessibilityRole="button" hitSlop={10}>
            <Text style={[styles.retry, { color: colors.primaryText }]}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : incidents.length === 0 ? (
        <Text style={[styles.message, { color: colors.gray500 }]}>{t('incidents.emptyRoute')}</Text>
      ) : (
        <IncidentList colors={colors} incidents={incidents} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    padding: CommonStyles.spacing.md,
    marginBottom: CommonStyles.spacing.sm,
    gap: CommonStyles.spacing.sm,
  },
  title: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  message: { fontSize: 13 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  errorText: { flex: 1 },
  retry: { fontSize: 13, fontWeight: '700' },
});
