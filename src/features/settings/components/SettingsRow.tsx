import React from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../../../styles/colors';

type SettingsRowVariant = 'nav' | 'toggle' | 'value' | 'external' | 'select';

interface SettingsRowProps {
  colors: ReturnType<typeof getTheme>;
  /** Nombre de icono Ionicons (ej. "language-outline") */
  icon: keyof typeof Ionicons.glyphMap | string;
  /** Color de acento del icono */
  iconColor: string;
  title: string;
  subtitle?: string;
  /**
   * - nav: fila que navega, muestra chevron
   * - toggle: fila con Switch a la derecha
   * - value: fila que navega y muestra un valor a la derecha (ej. "Español")
   * - external: fila que abre un enlace externo, muestra icono open-outline
   * - select: fila seleccionable de una lista de opciones, muestra un check cuando está activa
   */
  variant?: SettingsRowVariant;
  /** Marca la opción como seleccionada (variant "select") */
  selected?: boolean;
  /** Valor mostrado a la derecha (variant "value") */
  value?: string;
  /** Estado del switch (variant "toggle") */
  switchValue?: boolean;
  /** Callback del switch (variant "toggle") */
  onToggle?: (next: boolean) => void;
  /** Deshabilita la interacción (útil mientras carga el estado del switch) */
  disabled?: boolean;
  /** Acción al presionar la fila (variantes nav/value/external) */
  onPress?: () => void;
  /** true si es la última fila del grupo (oculta el divisor inferior) */
  isLast?: boolean;
  /** Tinte del texto del título (ej. destructivo para "Cerrar sesión") */
  titleColor?: string;
}

/**
 * Fila reutilizable de ajustes con icono Ionicons a la izquierda.
 * Soporta navegación (chevron), toggle (Switch), valor a la derecha y enlace externo.
 * El divisor inferior se dibuja salvo en la última fila del grupo (isLast).
 */
export default function SettingsRow({
  colors,
  icon,
  iconColor,
  title,
  subtitle,
  variant = 'nav',
  selected = false,
  value,
  switchValue,
  onToggle,
  disabled = false,
  onPress,
  isLast = false,
  titleColor,
}: SettingsRowProps) {
  const isInteractive = variant !== 'toggle' && !!onPress;
  const Container: React.ComponentType<any> = isInteractive ? TouchableOpacity : View;
  const whiteOnDark = colors.onPrimary;

  const renderRight = () => {
    switch (variant) {
      case 'toggle':
        return (
          <Switch
            value={!!switchValue}
            onValueChange={(next) => onToggle?.(next)}
            disabled={disabled}
            trackColor={{ false: colors.gray300, true: colors.primary }}
            thumbColor={whiteOnDark}
          />
        );
      case 'value':
        return (
          <View style={styles.valueWrap}>
            {value ? (
              <Text style={[styles.value, { color: colors.gray500 }]} numberOfLines={1}>
                {value}
              </Text>
            ) : null}
            <Ionicons name="chevron-forward" size={18} color={colors.gray400} />
          </View>
        );
      case 'external':
        return <Ionicons name="open-outline" size={18} color={colors.gray400} />;
      case 'select':
        return selected ? (
          <Ionicons name="checkmark-circle" size={22} color={iconColor} />
        ) : (
          <Ionicons name="ellipse-outline" size={22} color={colors.gray300} />
        );
      case 'nav':
      default:
        return <Ionicons name="chevron-forward" size={18} color={colors.gray400} />;
    }
  };

  return (
    <Container
      style={[styles.row, { borderBottomColor: colors.gray200, borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth }]}
      onPress={isInteractive ? onPress : undefined}
      activeOpacity={0.6}
      disabled={disabled}
      accessibilityRole={variant === 'toggle' ? 'switch' : isInteractive ? 'button' : undefined}
      accessibilityState={variant === 'select' ? { selected } : undefined}
      accessibilityLabel={title}
      accessibilityHint={subtitle}
    >
      <View style={[styles.iconWrap, { backgroundColor: titleColor ? colors.errorSoft : colors.primarySoft }]}>
        <Ionicons name={icon as any} size={20} color={iconColor} />
      </View>

      <View style={styles.textContainer}>
        <Text style={[styles.title, { color: titleColor ?? colors.gray800 }]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.gray500 }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {renderRight()}
    </Container>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: CommonStyles.spacing.md,
    paddingHorizontal: CommonStyles.spacing.md,
    minHeight: 60,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: CommonStyles.spacing.md,
  },
  textContainer: {
    flex: 1,
    marginRight: CommonStyles.spacing.sm,
  },
  title: {
    fontSize: 16,
    fontWeight: '500',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  valueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 160,
  },
  value: {
    fontSize: 14,
    flexShrink: 1,
  },
});
