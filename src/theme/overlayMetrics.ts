/**
 * Medidas de los overlays del mapa que también necesita la aritmética de layout pura
 * (`src/features/map/utils/mapOverlayLayout.ts`). Viven aparte de `mapOverlayStyles.ts` porque ese
 * archivo importa `react-native` y no puede cargarse en los tests de Node.
 */

/** Gap entre elementos flotantes apilados. */
export const ELEMENT_GAP = 8;

/**
 * Alto de un `MapBadge` (padding vertical 6 + una línea de 12 px + borde). Lo necesita la pila de
 * la esquina superior izquierda del mapa para colocar debajo el siguiente elemento.
 */
export const MAP_BADGE_HEIGHT = 32;
