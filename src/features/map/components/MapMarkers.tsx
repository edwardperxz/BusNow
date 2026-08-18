import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// Re-export del MapControlButton centralizado para compatibilidad.
export { MapControlButton } from '../../../components/map/MapOverlay';
export type { MapControlButtonProps } from '../../../components/map/MapOverlay';

// ============================================================================
// BusMarkerIcon — icono para marcador de bus en mapa nativo
// Círculo con fondo blanco y borde, icono de bus centrado.
// ============================================================================

interface BusMarkerIconProps {
  color: string; // color de fondo del bus (ej. primary o gray)
  size?: number; // tamaño total (default 32)
  iconSize?: number; // tamaño del icono bus (default 18)
}

export function BusMarkerIcon({ color, size = 32, iconSize = 18 }: BusMarkerIconProps) {
  return (
    <View style={styles.busMarkerContainer}>
      <View
        style={[
          styles.busMarkerBubble,
          {
            width: size,
            height: size * 0.75,
            borderRadius: 8,
            backgroundColor: '#FFFFFF',
            borderColor: color,
            borderWidth: 2,
          },
        ]}
      >
        <Ionicons name="bus" size={iconSize} color={color} />
      </View>
    </View>
  );
}

// ============================================================================
// StopMarkerIcon — icono para marcador de parada en mapa nativo
// Pin circular con icono de location.
// ============================================================================

interface StopMarkerIconProps {
  color?: string; // color del marcador (default slate)
  size?: number; // tamaño total (default 28)
  iconSize?: number; // tamaño del icono (default 14)
  label?: string; // etiqueta opcional sobre el marcador
}

export function StopMarkerIcon({
  color = '#64748B',
  size = 28,
  iconSize = 14,
  label,
}: StopMarkerIconProps) {
  return (
    <View style={styles.stopMarkerContainer}>
      <View
        style={[
          styles.stopMarkerBubble,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: '#FFFFFF',
            borderColor: color,
            borderWidth: 2,
          },
        ]}
      >
        <Ionicons name="location" size={iconSize} color={color} />
      </View>
      {label ? (
        <View style={[styles.stopLabel, { backgroundColor: '#FFFFFF', borderColor: `${color}20` }]}>
          <Ionicons name="information-circle-outline" size={10} color={color} />
        </View>
      ) : null}
    </View>
  );
}

// ============================================================================
// OriginMarkerIcon — marcador de origen (punto verde con "A")
// ============================================================================

interface OriginMarkerIconProps {
  size?: number;
}

export function OriginMarkerIcon({ size = 28 }: OriginMarkerIconProps) {
  return (
    <View
      style={[
        styles.originBubble,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}
    >
      <Ionicons name="location" size={size * 0.55} color="#FFFFFF" />
    </View>
  );
}

// ============================================================================
// DestinationMarkerIcon — marcador de destino (punto rojo con "B")
// ============================================================================

interface DestinationMarkerIconProps {
  size?: number;
}

export function DestinationMarkerIcon({ size = 28 }: DestinationMarkerIconProps) {
  return (
    <View
      style={[
        styles.destinationBubble,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}
    >
      <Ionicons name="location" size={size * 0.55} color="#FFFFFF" />
    </View>
  );
}

// ============================================================================
// WalkMarkerIcon — marcador de tramo a pie (persona caminando)
// ============================================================================

interface WalkMarkerIconProps {
  size?: number;
  iconSize?: number;
}

export function WalkMarkerIcon({ size = 28, iconSize = 16 }: WalkMarkerIconProps) {
  return (
    <View
      style={[
        styles.walkBubble,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}
    >
      <Ionicons name="walk" size={iconSize} color="#FFFFFF" />
    </View>
  );
}

const styles = StyleSheet.create({
  busMarkerContainer: {
    alignItems: 'center',
  },
  busMarkerBubble: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 3,
  },
  stopMarkerContainer: {
    alignItems: 'center',
  },
  stopMarkerBubble: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  stopLabel: {
    marginTop: 2,
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  originBubble: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2E7D32',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 3,
  },
  destinationBubble: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#C62828',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 3,
  },
  walkBubble: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#64748B',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
});
