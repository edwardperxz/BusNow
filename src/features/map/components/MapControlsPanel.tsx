import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTheme } from '../../../styles/colors';
import { MapType, useSettings } from '../../../context/SettingsContext';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';
import {
  getEdgeMargin,
  FLOAT_SHADOW,
  PANEL_BORDER_RADIUS,
  CARD_BORDER_RADIUS,
  Z_LAYERS,
  OVERLAY_BORDER,
  ELEMENT_GAP,
} from '../../../theme/mapOverlayStyles';
import { MapControlButton } from '../../../components/map/MapOverlay';

// Opciones del selector de tipo de mapa. El selector solo se muestra en nativo (iOS/Android),
// donde react-native-maps soporta `mapType`; en web (MapLibre) el mapa mantiene su estilo vectorial.
const MAP_TYPE_OPTIONS: Array<{ value: MapType; icon: keyof typeof Ionicons.glyphMap; labelKey: string }> = [
  { value: 'standard', icon: 'map-outline', labelKey: 'map.mapTypeStandard' },
  { value: 'hybrid', icon: 'earth-outline', labelKey: 'map.mapTypeHybrid' },
];

interface MapControlsPanelProps {
  colors: ReturnType<typeof getTheme>;
  activeRouteName: string | null;
  location: Location.LocationObject | null;
  onCenterUser: () => void;
  demoMode: boolean;
  /** Cuando false, oculta todos los controles flotantes (p. ej. modal abierto). */
  overlaysVisible?: boolean;
  /**
   * Distancia al borde superior del contenedor. La pantalla del mapa la pasa siempre: su contenedor
   * ya está dentro del safe area, así que sumar aquí `insets.top` otra vez bajaba la columna (y con
   * ella la tarjeta de ETA y el itinerario) el alto del notch de más. El cálculo propio queda solo
   * como respaldo para usos sueltos del componente.
   */
  topOffset?: number;
  /**
   * Alto real ocupado por la columna de controles. El mapa ancla la tarjeta de ETA justo debajo,
   * así que necesita la medida y no una constante estimada (que es lo que producía solapamientos).
   */
  onHeightChange?: (height: number) => void;
}

function MapControlsPanel({
  colors,
  activeRouteName,
  location,
  onCenterUser,
  demoMode,
  overlaysVisible = true,
  topOffset,
  onHeightChange,
}: MapControlsPanelProps) {
  const { t, mapType, setMapType } = useSettings();
  const insets = useSafeAreaInsets();
  const { isSmallPhone, isTablet, isDesktop, isLandscape } = useResponsiveLayout();

  // El selector de capas está desplegado o colapsado.
  const [layersOpen, setLayersOpen] = useState(false);
  // Solo iOS/Android: react-native-maps expone `mapType`. En web no se muestra el selector.
  const showLayersControl = Platform.OS !== 'web';

  // Márgenes laterales según dispositivo (usando helper centralizado).
  const hInset = getEdgeMargin(isDesktop, isTablet, isSmallPhone);
  // Ancho del chip de info de ruta.
  const chipMaxWidth = isDesktop ? 260 : isTablet ? 230 : isSmallPhone ? 170 : 200;

  const resolvedTopOffset =
    topOffset ?? Math.max(hInset, insets.top) + (isLandscape ? 8 : isDesktop ? 12 : 10);

  if (!overlaysVisible) return null;

  // Solo hay ruta activa mostrable cuando el nombre existe y no está vacío.
  const hasActiveRoute = Boolean(activeRouteName && activeRouteName.trim());

  return (
    <View
      style={[
        styles.container,
        { right: hInset, top: resolvedTopOffset },
      ]}
      // Con el menú de capas desplegado la columna crece; no se reporta para que la tarjeta de ETA
      // no dé un salto cada vez que se abre y se cierra (el menú es efímero y se pinta encima).
      onLayout={(event) => {
        if (!layersOpen) {
          onHeightChange?.(event.nativeEvent.layout.height);
        }
      }}
    >
      {/* Tarjeta de ruta activa: solo se muestra cuando hay una ruta activa mostrable.
          (La ubicación/conteo de buses no se muestra: solo alimenta el ETA.) */}
      {hasActiveRoute && (
        <View
          style={[
            styles.infoCard,
            {
              backgroundColor: colors.white,
              maxWidth: chipMaxWidth,
              borderColor: `${colors.primary}18`,
            },
          ]}
        >
          <Text style={[styles.routeLabel, { color: colors.gray500 }]}>{t('map.currentRoute')}</Text>
          <Text style={[styles.routeName, { color: colors.gray900 }]} numberOfLines={1}>
            {activeRouteName}
          </Text>
        </View>
      )}

      {/* Botón de centrar en el usuario */}
      {location && (
        <MapControlButton
          iconName="locate"
          iconColor={colors.primaryText}
          iconSize={isSmallPhone ? 18 : 20}
          backgroundColor={colors.white}
          onPress={onCenterUser}
          accessibilityLabel={t('map.centerOnMe')}
          style={{ borderColor: `${colors.primary}18` }}
        />
      )}

      {/* Selector de tipo de mapa (solo nativo): botón de capas que despliega las opciones. */}
      {showLayersControl && (
        <View style={styles.layersWrapper}>
          <MapControlButton
            iconName="layers-outline"
            iconColor={layersOpen ? colors.onPrimary : colors.primaryText}
            iconSize={isSmallPhone ? 18 : 20}
            backgroundColor={layersOpen ? colors.primary : colors.white}
            onPress={() => setLayersOpen((open) => !open)}
            accessibilityLabel={t('map.mapType')}
            style={{ borderColor: `${colors.primary}18` }}
          />

          {layersOpen && (
            <View style={[styles.layersMenu, { backgroundColor: colors.white, borderColor: `${colors.primary}18` }]}>
              {MAP_TYPE_OPTIONS.map((option) => {
                const selected = option.value === mapType;
                return (
                  <TouchableOpacity
                    key={option.value}
                    style={[styles.layersOption, selected && { backgroundColor: `${colors.primary}12` }]}
                    onPress={() => {
                      void setMapType(option.value);
                      setLayersOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Ionicons
                      name={option.icon}
                      size={16}
                      color={selected ? colors.primaryText : colors.gray600}
                    />
                    <Text
                      style={[
                        styles.layersOptionText,
                        { color: selected ? colors.primaryText : colors.gray700 },
                      ]}
                    >
                      {t(option.labelKey)}
                    </Text>
                    {selected && <Ionicons name="checkmark" size={16} color={colors.primaryText} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* Banner de modo demo */}
      {demoMode && (
        <View style={[styles.demoBadge, { backgroundColor: colors.accent }]}>
          <Text style={styles.demoBadgeText}>{t('map.demoMode')}</Text>
        </View>
      )}
    </View>
  );
}

/** Memorizado: la columna de controles no cambia durante el dibujado del viaje. */
export default React.memo(MapControlsPanel);

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    pointerEvents: 'box-none',
    alignItems: 'flex-end',
    gap: ELEMENT_GAP,
    zIndex: Z_LAYERS.infoPanels,
  },
  infoCard: {
    borderRadius: CARD_BORDER_RADIUS,
    borderWidth: 1,
    borderColor: OVERLAY_BORDER,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...FLOAT_SHADOW,
  },
  routeLabel: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  routeName: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 1,
  },
  layersWrapper: {
    alignItems: 'flex-end',
    gap: ELEMENT_GAP,
  },
  layersMenu: {
    borderRadius: PANEL_BORDER_RADIUS,
    borderWidth: 1,
    borderColor: OVERLAY_BORDER,
    paddingVertical: 4,
    minWidth: 160,
    ...FLOAT_SHADOW,
  },
  layersOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    marginHorizontal: 4,
  },
  layersOptionText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  demoBadge: {
    position: 'absolute',
    top: -2,
    right: 0,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    alignSelf: 'flex-end',
  },
  demoBadgeText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 10,
  },
});
