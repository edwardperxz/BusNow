import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { FLOAT_SHADOW, CARD_BORDER_RADIUS } from '../../../theme/mapOverlayStyles';
import type { Incident } from '../../../services/incidentService';
import IncidentList from './IncidentList';

interface MapIncidentsChipProps {
  colors: ReturnType<typeof getTheme>;
  incidents: Incident[];
  failed: boolean;
  onRetry: () => void;
}

/** Aviso compacto sobre el mapa; al tocarlo despliega la lista. Sin incidentes no ocupa espacio. */
export default function MapIncidentsChip({ colors, incidents, failed, onRetry }: MapIncidentsChipProps) {
  const { t } = useSettings();
  const [open, setOpen] = useState(false);

  if (!failed && incidents.length === 0) {
    return null;
  }

  const label = failed
    ? t('incidents.errorShort')
    : incidents.length === 1
      ? t('incidents.countOne')
      : t('incidents.countMany').replace('{count}', String(incidents.length));

  return (
    <View style={[styles.card, { backgroundColor: colors.white }]}>
      <TouchableOpacity
        style={styles.header}
        onPress={failed ? onRetry : () => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityState={failed ? undefined : { expanded: open }}
      >
        <Ionicons name={failed ? 'cloud-offline-outline' : 'warning'} size={16} color={colors.accent} />
        <Text style={[styles.label, { color: colors.gray800 }]}>{label}</Text>
        <Ionicons
          name={failed ? 'refresh' : open ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={colors.gray600}
        />
      </TouchableOpacity>
      {open && !failed ? (
        <ScrollView style={styles.body}>
          <IncidentList colors={colors} incidents={incidents} />
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: CARD_BORDER_RADIUS, ...FLOAT_SHADOW },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  label: { flexShrink: 1, fontSize: 13, fontWeight: '700' },
  body: { maxHeight: 200, paddingHorizontal: 12, marginBottom: 10 },
});
