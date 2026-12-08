import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../hooks/useAppTheme';
import { useSettings } from '../context/SettingsContext';

/** Quien explora la demo debe saber que ni los buses ni su ubicación son reales. */
export default function DemoBanner({ onShowTour, onFeedback }: { onShowTour: () => void; onFeedback: () => void }) {
  const { colors } = useAppTheme();
  const { t } = useSettings();

  return (
    <View style={[styles.banner, { backgroundColor: colors.accentSoft }]}>
      <Text style={[styles.text, { color: colors.accentText }]}>{t('demo.banner')}</Text>
      <Pressable onPress={onShowTour} hitSlop={10} accessibilityRole="button">
        <Text style={[styles.text, styles.link, { color: colors.accentText }]}>{t('demo.tour')}</Text>
      </Pressable>
      <Pressable onPress={onFeedback} hitSlop={10} accessibilityRole="button">
        <Text style={[styles.text, styles.link, { color: colors.accentText }]}>{t('demo.feedback')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 10, paddingVertical: 4, paddingHorizontal: 8 },
  text: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  link: { textDecorationLine: 'underline' },
});
