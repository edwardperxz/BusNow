import React from 'react';
import { Image, StyleProp, View, ViewStyle } from 'react-native';

import { useSettings } from '../../context/SettingsContext';

/**
 * Superficie sobre la que se dibuja el logo.
 * - `dark`: verde de marca, negro o cualquier fondo oscuro -> logo blanco.
 * - `light`: blanco o gris muy claro -> logo verde.
 * - `auto`: resuelve según el tema activo de la app.
 */
export type BrandSurface = 'dark' | 'light' | 'auto';

interface BrandLogoProps {
  /** Fondo sobre el que se coloca el logo. Por defecto `auto`. */
  surface?: BrandSurface;
  /** Ancho del logo en px, sin contar la zona de protección. */
  width: number;
  /** Añade la zona de protección alrededor del logo. Actívala salvo que el contenedor ya reserve ese aire. */
  withClearSpace?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Archivos del logotipo indexados por el tono de la superficie que hay debajo.
 * Se exponen para los casos que no pueden usar `<BrandLogo />` —por ejemplo la
 * máscara animada del splash—; para todo lo demás, usa el componente.
 */
export const BRAND_LOCKUP = {
  light: require('../../../assets/brand/lockup-dark.png'), // logo verde sobre fondo claro
  dark: require('../../../assets/brand/lockup-light.png'), // logo blanco sobre fondo oscuro
};

/** Proporción ancho/alto del lockup (1200x1013 en los maestros generados). */
export const BRAND_LOCKUP_ASPECT_RATIO = 1200 / 1013;

/**
 * Ancho mínimo con el que el wordmark sigue siendo legible. Por debajo el logo no
 * debe usarse: recurre al color de marca y a la tipografía.
 */
export const BRAND_LOGO_MIN_WIDTH = 64;

/** Zona de protección: aire mínimo alrededor del logo, relativo a su ancho. */
const CLEAR_SPACE_RATIO = 0.12;

/**
 * Logotipo de BusNow. Único punto por el que la marca entra en la interfaz: elige el
 * archivo correcto según el fondo, reserva la zona de protección y garantiza el
 * tamaño mínimo. No admite recoloreado ni deformación a propósito — el logo se usa
 * tal cual está definido en `assets/brand/`.
 */
export default function BrandLogo({
  surface = 'auto',
  width,
  withClearSpace = true,
  style,
}: BrandLogoProps) {
  const { theme } = useSettings();
  const resolved: 'dark' | 'light' = surface === 'auto' ? (theme === 'dark' ? 'dark' : 'light') : surface;

  if (__DEV__ && width < BRAND_LOGO_MIN_WIDTH) {
    console.warn(
      `[BrandLogo] ${width}px es menor que el mínimo de marca (${BRAND_LOGO_MIN_WIDTH}px). ` +
        'A ese tamaño el wordmark deja de leerse: usa el color de marca en su lugar.',
    );
  }

  const logoWidth = Math.max(width, BRAND_LOGO_MIN_WIDTH);
  const padding = withClearSpace ? Math.round(logoWidth * CLEAR_SPACE_RATIO) : 0;

  return (
    <View style={[{ padding }, style]}>
      <Image
        source={BRAND_LOCKUP[resolved]}
        style={{ width: logoWidth, height: Math.round(logoWidth / BRAND_LOCKUP_ASPECT_RATIO) }}
        resizeMode="contain"
        accessibilityRole="image"
        accessibilityLabel="BusNow"
      />
    </View>
  );
}
