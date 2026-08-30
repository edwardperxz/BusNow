/**
 * Estilos centralizados para elementos flotantes sobre mapas.
 *
 * Todos los componentes de overlay deben usar estos estilos para garantizar
 * consistencia visual en todas las pantallas con mapa.
 */
import { Platform } from 'react-native';

// ============================================================================
// Tokens de diseño
// ============================================================================

/** Tamaño mínimo táctil (Apple HIG / Material Design) */
export const MIN_TOUCH_SIZE = 44;

/** Tamaño preferido para botones de control */
export const CONTROL_BUTTON_SIZE = 48;

/** Radio de bordes para botones circulares */
export const BUTTON_RADIUS = 24;

/** Radio de bordes para paneles/cards */
export const PANEL_BORDER_RADIUS = 16;

/** Radio de bordes para cards grandes (ETA) */
export const CARD_BORDER_RADIUS = 20;

// ============================================================================
// Espaciado consistente
// ============================================================================

/** Margen desde los bordes de la pantalla (desktop) */
export const EDGE_MARGIN_DESKTOP = 24;

/** Margen desde los bordes de la pantalla (tablet) */
export const EDGE_MARGIN_TABLET = 20;

/** Margen desde los bordes de la pantalla (phone) */
export const EDGE_MARGIN_PHONE = 16;

/** Margen mínimo para phones pequeños */
export const EDGE_MARGIN_SMALL_PHONE = 12;

/** Gap entre elementos flotantes (definido en `overlayMetrics` para poder testear el layout). */
export { ELEMENT_GAP, MAP_BADGE_HEIGHT } from './overlayMetrics';

// ============================================================================
// Sombras consistentes
// ============================================================================

/** Sombra estándar para elementos flotantes sobre mapa */
export const FLOAT_SHADOW = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 2 } as { width: number; height: number },
  shadowOpacity: 0.12,
  shadowRadius: 6,
  elevation: 4,
};

/** Sombra elevada para modales/popups */
export const ELEVATED_SHADOW = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 4 } as { width: number; height: number },
  shadowOpacity: 0.15,
  shadowRadius: 8,
  elevation: 6,
};

/** Sombra sutil para elementos pequeños */
export const SUBTLE_SHADOW = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 1 } as { width: number; height: number },
  shadowOpacity: 0.1,
  shadowRadius: 4,
  elevation: 3,
};

// ============================================================================
// Z-Index layers
// ============================================================================

/**
 * Sistema de capas para evitar superposiciones:
 *
 * 100  - Fondo del mapa
 * 200  - Marcadores del mapa
 * 300  - Paneles de información (ETA, controles)
 * 400  - Buscador / paneles de búsqueda
 * 500  - Botones de acción flotantes (cerrar, zoom)
 * 600  - Banners de notificación / uso
 * 700  - Modales y popups
 * 800  - Overlays de bloqueo
 */
export const Z_LAYERS = {
  mapBackground: 100,
  mapMarkers: 200,
  infoPanels: 300,
  searchPanels: 400,
  floatingButtons: 500,
  notificationBanners: 600,
  modals: 700,
  lockOverlays: 800,
} as const;

// ============================================================================
// Colores de overlay (independientes del tema)
// ============================================================================

/** Color de fondo para botones flotantes sobre mapa */
export const OVERLAY_BUTTON_BG = '#FFFFFF';

/** Color de fondo para paneles/cards sobre mapa */
export const OVERLAY_PANEL_BG = '#FFFFFF';

/** Borde sutil para elementos sobre mapa */
export const OVERLAY_BORDER = 'rgba(0, 61, 45, 0.12)';

/** Opacidad para overlays de bloqueo */
export const LOCK_OVERLAY_OPACITY = 'rgba(0, 0, 0, 0.45)';

// ============================================================================
// Helpers para márgenes según dispositivo
// ============================================================================

export function getEdgeMargin(isDesktop: boolean, isTablet: boolean, isSmallPhone: boolean): number {
  if (isDesktop) return EDGE_MARGIN_DESKTOP;
  if (isTablet) return EDGE_MARGIN_TABLET;
  if (isSmallPhone) return EDGE_MARGIN_SMALL_PHONE;
  return EDGE_MARGIN_PHONE;
}

export function getControlButtonSize(isDesktop: boolean, isTablet: boolean, isSmallPhone: boolean): number {
  if (isDesktop) return 52;
  if (isTablet) return 50;
  if (isSmallPhone) return MIN_TOUCH_SIZE;
  return CONTROL_BUTTON_SIZE;
}
