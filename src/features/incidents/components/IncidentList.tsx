import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import type { Incident, IncidentType } from '../../../services/incidentService';
import { formatElapsedShort } from '../../routes/utils/time';

const INCIDENT_ICONS: Record<IncidentType, keyof typeof Ionicons.glyphMap> = {
  traffic: 'car-outline',
  obstruction: 'construct-outline',
  accident: 'warning-outline',
};

interface IncidentListProps {
  colors: ReturnType<typeof getTheme>;
  incidents: Incident[];
}

export default function IncidentList({ colors, incidents }: IncidentListProps) {
  const { t } = useSettings();
  const now = new Date();

  return (
    <View style={styles.list}>
      {incidents.map((incident) => (
        <View key={incident.id} style={styles.row}>
          <Ionicons
            name={INCIDENT_ICONS[incident.type] ?? 'alert-circle-outline'}
            size={18}
            color={colors.accent}
          />
          <View style={styles.text}>
            <Text style={[styles.title, { color: colors.gray900 }]}>
              {t(`incidents.types.${incident.type}`)}
            </Text>
            {incident.description ? (
              <Text style={[styles.meta, { color: colors.gray600 }]}>{incident.description}</Text>
            ) : null}
            <Text style={[styles.meta, { color: colors.gray500 }]}>
              {t('incidents.reportedAgo').replace(
                '{time}',
                formatElapsedShort(Date.parse(incident.createdAt), now)
              )}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  text: { flex: 1 },
  title: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 1 },
});
