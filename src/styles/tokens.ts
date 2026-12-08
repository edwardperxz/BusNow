import { Platform, TextStyle, ViewStyle } from 'react-native';

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 40 } as const;

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

/** Objetivo táctil mínimo (Android 48dp, iOS 44pt). */
export const TOUCH_TARGET = 48;

/** Anchos máximos de columna en tablet y escritorio. */
export const contentWidth = { form: 460, reading: 680, list: 960 } as const;

const shadow = (height: number, blur: number, opacity: number, elevation: number): ViewStyle =>
  Platform.select<ViewStyle>({
    web: { boxShadow: `0px ${height}px ${blur}px rgba(0, 38, 27, ${opacity})` } as ViewStyle,
    default: {
      shadowColor: '#00261B',
      shadowOffset: { width: 0, height },
      shadowOpacity: opacity,
      shadowRadius: blur / 2,
      elevation,
    },
  })!;

export const elevation = {
  card: shadow(2, 10, 0.07, 2),
  raised: shadow(6, 18, 0.14, 6),
  overlay: shadow(12, 32, 0.22, 12),
};

/**
 * Familia condensada que repite el trazo del logotipo. Solo para títulos, cifras de
 * llegada y códigos de ruta; el texto corrido usa la fuente del sistema.
 */
export const fonts = {
  display: 'BarlowCondensed_700Bold',
  displaySemi: 'BarlowCondensed_600SemiBold',
} as const;

// Android recorta los descendentes de la condensada con un interlineado ajustado: ~1.25 del tamaño.
export const type = {
  display: { fontFamily: fonts.display, fontSize: 34, lineHeight: 43 },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 33 },
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18 },
  overline: { fontFamily: fonts.displaySemi, fontSize: 14, lineHeight: 18, letterSpacing: 1.2, textTransform: 'uppercase' },
} satisfies Record<string, TextStyle>;
