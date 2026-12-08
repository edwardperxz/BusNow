import React, { useState } from 'react';
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { FLOAT_SHADOW, CARD_BORDER_RADIUS } from '../../../theme/mapOverlayStyles';

interface MapLocationNoticeProps {
  colors: ReturnType<typeof getTheme>;
  canAsk: boolean;
  retrying: boolean;
  onRetry: () => void;
}

/** Nota descartable: el mapa funciona sin ubicación y aquí se puede activar si se quiere. */
export default function MapLocationNotice({ colors, canAsk, retrying, onRetry }: MapLocationNoticeProps) {
  const { t } = useSettings();
  const [dismissed, setDismissed] = useState(false);
  const useSettingsApp = !canAsk && Platform.OS !== 'web';

  if (dismissed) {
    return null;
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.white }]}>
      <View style={styles.row}>
        <Text style={[styles.text, { color: colors.gray700 }]}>{t('map.noLocationNotice')}</Text>
        <TouchableOpacity
          onPress={() => setDismissed(true)}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          hitSlop={10}
        >
          <Ionicons name="close" size={16} color={colors.gray500} />
        </TouchableOpacity>
      </View>
      <TouchableOpacity
        onPress={() => (useSettingsApp ? void Linking.openSettings() : onRetry())}
        disabled={retrying}
        accessibilityRole="button"
        hitSlop={8}
      >
        <Text style={[styles.action, { color: colors.primaryText }]}>
          {useSettingsApp ? t('eta.openDeviceSettings') : t('eta.allowLocation')}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: CARD_BORDER_RADIUS, paddingHorizontal: 12, paddingVertical: 10, gap: 6, ...FLOAT_SHADOW },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  text: { flex: 1, fontSize: 12, fontWeight: '500' },
  action: { fontSize: 13, fontWeight: '700' },
});
