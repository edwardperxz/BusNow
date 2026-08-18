import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getTheme } from '../../../styles/colors';

interface AuthErrorBannerProps {
  colors: ReturnType<typeof getTheme>;
  /** Mensaje a mostrar. Si es null/vacío no se renderiza nada. */
  message?: string | null;
}

/** Banner rojo superior para errores de red o credenciales. */
export default function AuthErrorBanner({ colors, message }: AuthErrorBannerProps) {
  if (!message) return null;

  return (
    <View
      style={[styles.banner, { backgroundColor: `${colors.error}14`, borderColor: `${colors.error}55` }]}
      accessibilityRole="alert"
    >
      <Ionicons name="alert-circle" size={18} color={colors.error} />
      <Text style={[styles.text, { color: colors.error }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 16,
  },
  text: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
});
