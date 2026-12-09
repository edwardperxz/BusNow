import { Platform, useWindowDimensions } from 'react-native';

/**
 * A partir de este ancho la web deja de imitar al teléfono: barra de navegación superior, mapa con
 * columna lateral y listas con su detalle al lado. Cubre tablets en horizontal y cualquier
 * escritorio; por debajo la web se comporta igual que la app.
 */
export const WIDE_WEB_MIN_WIDTH = 900;

/** Ancho de la columna lateral (buscador del mapa, lista de rutas) en la web ancha. */
export function sidePaneWidth(windowWidth: number): number {
  return windowWidth < 1200 ? 360 : 420;
}

export function isWideWebWidth(width: number): boolean {
  return Platform.OS === 'web' && width >= WIDE_WEB_MIN_WIDTH;
}

/** `true` en la web con pantalla ancha (ver `WIDE_WEB_MIN_WIDTH`). Siempre `false` en la app nativa. */
export function useWideWeb(): boolean {
  const { width } = useWindowDimensions();
  return isWideWebWidth(width);
}
