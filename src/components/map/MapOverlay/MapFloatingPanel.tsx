import React from 'react';
import { View, ViewStyle, StyleProp, Text, StyleSheet } from 'react-native';
import {
  PANEL_BORDER_RADIUS,
  CARD_BORDER_RADIUS,
  FLOAT_SHADOW,
  ELEVATED_SHADOW,
  OVERLAY_PANEL_BG,
  OVERLAY_BORDER,
  Z_LAYERS,
} from '../../../theme/mapOverlayStyles';

// ============================================================================
// MapFloatingPanel — panel flotante para información sobre el mapa
// ============================================================================

export interface MapFloatingPanelProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Nivel de elevación: 'card' (panel estándar) | 'elevated' (modal/popup) */
  elevation?: 'card' | 'elevated';
  /** Ancho máximo del panel */
  maxWidth?: number;
  /** Padding interno (default 14) */
  padding?: number;
  /** Borde visible (default true) */
  bordered?: boolean;
  /** Color de borde personalizado */
  borderColor?: string;
  /** Color de fondo personalizado */
  backgroundColor?: string;
}

/**
 * Panel flotante para mostrar información sobre el mapa.
 *
 * - Bordes redondeados consistentes.
 * - Sombra uniforme vía FLOAT_SHADOW.
 * - Fondo blanco por defecto, personalizable.
 * - Padding configurable.
 */
export function MapFloatingPanel({
  children,
  style,
  elevation = 'card',
  maxWidth,
  padding = 14,
  bordered = true,
  borderColor = OVERLAY_BORDER,
  backgroundColor = OVERLAY_PANEL_BG,
}: MapFloatingPanelProps) {
  const shadowStyle = elevation === 'elevated' ? ELEVATED_SHADOW : FLOAT_SHADOW;

  return (
    <View
      style={[
        {
          borderRadius: CARD_BORDER_RADIUS,
          backgroundColor,
          padding,
          zIndex: Z_LAYERS.infoPanels,
          maxWidth,
        },
        bordered && {
          borderWidth: 1,
          borderColor,
        },
        shadowStyle,
        style,
      ]}
    >
      {children}
    </View>
  );
}

// ============================================================================
// MapInfoChip — chip informativo pequeño (etiqueta de ruta, estado, etc.)
// ============================================================================

export interface MapInfoChipProps {
  label: string;
  subtitle?: string;
  style?: ViewStyle;
  textColor?: string;
  subtitleColor?: string;
  backgroundColor?: string;
  maxWidth?: number;
}

/**
 * Chip informativo compacto para mostrar datos breves sobre el mapa
 * (nombre de ruta, estado, etc.).
 */
export function MapInfoChip({
  label,
  subtitle,
  style,
  textColor,
  subtitleColor,
  backgroundColor = OVERLAY_PANEL_BG,
  maxWidth = 200,
}: MapInfoChipProps) {
  return (
    <View
      style={[
        styles.infoChip,
        {
          backgroundColor,
          maxWidth,
          borderColor: OVERLAY_BORDER,
        },
        FLOAT_SHADOW,
        style,
      ]}
    >
      <Text
        style={[
          styles.chipLabel,
          { color: textColor },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {subtitle ? (
        <Text
          style={[
            styles.chipSubtitle,
            { color: subtitleColor },
          ]}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

// ============================================================================
// MapBadge — badge pequeño para indicadores (modo demo, usos, etc.)
// ============================================================================

export interface MapBadgeProps {
  children: React.ReactNode;
  style?: ViewStyle;
  backgroundColor?: string;
  borderColor?: string;
  textColor?: string;
}

/**
 * Badge compacto para indicadores de estado sobre el mapa.
 */
export function MapBadge({
  children,
  style,
  backgroundColor = '#FFFFFF',
  borderColor = OVERLAY_BORDER,
  textColor,
}: MapBadgeProps) {
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor, borderColor },
        FLOAT_SHADOW,
        style,
      ]}
    >
      {typeof children === 'string' ? (
        <Text style={[styles.badgeText, { color: textColor }]}>{children}</Text>
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  infoChip: {
    borderRadius: PANEL_BORDER_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chipLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  chipSubtitle: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  badge: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
