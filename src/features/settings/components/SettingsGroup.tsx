import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CommonStyles, getTheme } from '../../../styles/colors';

interface SettingsGroupProps {
  colors: ReturnType<typeof getTheme>;
  /** Título de sección en mayúsculas (ej. "PREFERENCIAS") */
  title?: string;
  children: React.ReactNode;
  /** Texto de ayuda opcional bajo el grupo */
  footer?: string;
}

/**
 * Contenedor de un grupo de ajustes al estilo lista iOS:
 * título de sección en mayúsculas + tarjeta con filas separadas por divisores.
 * Las filas hijas gestionan sus propios divisores (ver SettingsRow).
 */
export default function SettingsGroup({ colors, title, children, footer }: SettingsGroupProps) {
  return (
    <View style={styles.wrapper}>
      {title ? (
        <Text style={[styles.title, { color: colors.gray500 }]}>{title}</Text>
      ) : null}

      <View style={[styles.card, { backgroundColor: colors.white }]}>{children}</View>

      {footer ? (
        <Text style={[styles.footer, { color: colors.gray500 }]}>{footer}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: CommonStyles.spacing.lg,
  },
  title: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: CommonStyles.spacing.sm,
    marginLeft: CommonStyles.spacing.xs,
  },
  card: {
    borderRadius: CommonStyles.borderRadius.large,
    overflow: 'hidden',
    ...CommonStyles.cardShadow,
  },
  footer: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: CommonStyles.spacing.sm,
    marginLeft: CommonStyles.spacing.xs,
  },
});
