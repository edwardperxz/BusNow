import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { PasswordStrength } from '../utils/validation';

interface PasswordStrengthBarProps {
  colors: ReturnType<typeof getTheme>;
  strength: PasswordStrength;
}

/** Barra visual de fuerza de contraseña (débil / media / fuerte). */
export default function PasswordStrengthBar({ colors, strength }: PasswordStrengthBarProps) {
  const { t } = useSettings();

  const config: Record<PasswordStrength, { segments: number; color: string; label: string }> = {
    weak: { segments: 1, color: colors.error, label: t('auth.passwordStrengthWeak') },
    medium: { segments: 2, color: colors.accent, label: t('auth.passwordStrengthMedium') },
    strong: { segments: 3, color: colors.primaryText, label: t('auth.passwordStrengthStrong') },
  };

  const { segments, color, label } = config[strength];

  return (
    <View style={styles.wrapper}>
      <View style={styles.bars}>
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={[
              styles.segment,
              { backgroundColor: i < segments ? color : colors.gray200 },
            ]}
          />
        ))}
      </View>
      <Text style={[styles.label, { color }]}>
        {t('auth.passwordStrengthLabel')}: {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: -4,
    marginBottom: 12,
  },
  bars: {
    flexDirection: 'row',
    gap: 6,
  },
  segment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  label: {
    fontSize: 12,
    marginTop: 6,
    marginLeft: 4,
    fontWeight: '500',
  },
});
