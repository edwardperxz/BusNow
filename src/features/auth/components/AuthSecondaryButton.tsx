import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { getTheme } from '../../../styles/colors';

interface AuthSecondaryButtonProps {
  colors: ReturnType<typeof getTheme>;
  label: string;
  onPress: () => void;
}

/** Botón secundario con contorno, para acciones opcionales (ej. continuar sin cuenta). */
export default function AuthSecondaryButton({ colors, label, onPress }: AuthSecondaryButtonProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      style={[styles.button, { borderColor: colors.gray300, backgroundColor: colors.white }]}
    >
      <Text style={[styles.label, { color: colors.gray700 }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 54,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
  },
});
