import React from 'react';
import { TouchableOpacity, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  MIN_TOUCH_SIZE,
  CONTROL_BUTTON_SIZE,
  FLOAT_SHADOW,
  SUBTLE_SHADOW,
  OVERLAY_BUTTON_BG,
  Z_LAYERS,
} from '../../../theme/mapOverlayStyles';

// ============================================================================
// MapControlButton — botón circular flotante estándar
// ============================================================================

export interface MapControlButtonProps {
  iconName: React.ComponentProps<typeof Ionicons>['name'];
  iconColor: string;
  backgroundColor?: string;
  size?: number;
  iconSize?: number;
  onPress: () => void;
  accessibilityLabel: string;
  style?: ViewStyle;
  disabled?: boolean;
  /** Nivel de sombra: 'float' (estándar) | 'subtle' (suave) */
  shadow?: 'float' | 'subtle';
}

/**
 * Botón circular flotante para controles sobre el mapa.
 *
 * - Tamaño mínimo táctil: 44×44px (cumple accesibilidad).
 * - Sombra consistente vía FLOAT_SHADOW.
 * - Fondo blanco por defecto, personalizable.
 * - Responsive: tamaño ajustable según dispositivo.
 */
export function MapControlButton({
  iconName,
  iconColor,
  backgroundColor = OVERLAY_BUTTON_BG,
  size,
  iconSize = 20,
  onPress,
  accessibilityLabel,
  style,
  disabled = false,
  shadow = 'float',
}: MapControlButtonProps) {
  const computedSize = size ?? CONTROL_BUTTON_SIZE;
  const borderRadius = computedSize / 2;
  const shadowStyle = shadow === 'subtle' ? SUBTLE_SHADOW : FLOAT_SHADOW;

  return (
    <TouchableOpacity
      style={[
        {
          width: computedSize,
          height: computedSize,
          borderRadius,
          backgroundColor,
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: Z_LAYERS.floatingButtons,
          opacity: disabled ? 0.5 : 1,
        },
        shadowStyle,
        style,
      ]}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
    >
      <Ionicons name={iconName} size={iconSize} color={iconColor} />
    </TouchableOpacity>
  );
}

// ============================================================================
// MapControlStack — pila vertical de botones de control
// ============================================================================

export interface MapControlStackProps {
  children: React.ReactNode;
  style?: ViewStyle;
  gap?: number;
}

/**
 * Contenedor vertical para apilar botones de control con espaciado consistente.
 * Se ubica típicamente en la zona bottom-right o top-right del mapa.
 */
export function MapControlStack({ children, style, gap = 8 }: MapControlStackProps) {
  return (
    <View style={[{ gap }, style]}>
      {children}
    </View>
  );
}
