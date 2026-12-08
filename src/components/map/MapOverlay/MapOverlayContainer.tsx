import React from 'react';
import { View, ViewStyle } from 'react-native';
import { Z_LAYERS } from '../../../theme/mapOverlayStyles';

// ============================================================================
// MapOverlayContainer — contenedor posicionado para elementos flotantes
// ============================================================================

export interface MapOverlayContainerProps {
  children: React.ReactNode;
  style?: ViewStyle;
  /** Zona del mapa: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' */
  zone?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  /** Offset adicional desde el borde superior (px). Se suma al safe area. */
  topOffset?: number;
  /** Offset adicional desde el borde inferior (px). */
  bottomOffset?: number;
  /** Ocultar el contenedor (p. ej. cuando hay modal abierto). */
  hidden?: boolean;
}

/**
 * Contenedor que posiciona elementos flotantes en zonas predefinidas del mapa,
 * respetando safe area insets y evitando superposiciones.
 *
 * Uso:
 * ```tsx
 * <MapOverlayContainer zone="top-right" topOffset={safeTopOffset} hidden={!visible}>
 *   <MapControlButton ... />
 * </MapOverlayContainer>
 * ```
 */
export function MapOverlayContainer({
  children,
  style,
  zone = 'top-right',
  topOffset,
  bottomOffset,
  hidden,
}: MapOverlayContainerProps) {
  if (hidden) return null;

  const zoneStyle: { -readonly [K in keyof ViewStyle]: ViewStyle[K] } = {
    position: 'absolute',
    zIndex: Z_LAYERS.infoPanels,
  };

  switch (zone) {
    case 'top-left':
      zoneStyle.top = topOffset ?? 0;
      zoneStyle.left = 0;
      zoneStyle.alignItems = 'flex-start';
      break;
    case 'top-right':
      zoneStyle.top = topOffset ?? 0;
      zoneStyle.right = 0;
      zoneStyle.alignItems = 'flex-end';
      break;
    case 'bottom-left':
      zoneStyle.bottom = bottomOffset ?? 0;
      zoneStyle.left = 0;
      zoneStyle.alignItems = 'flex-start';
      break;
    case 'bottom-right':
      zoneStyle.bottom = bottomOffset ?? 0;
      zoneStyle.right = 0;
      zoneStyle.alignItems = 'flex-end';
      break;
  }

  return (
    <View style={[zoneStyle, style]}>
      {children}
    </View>
  );
}
