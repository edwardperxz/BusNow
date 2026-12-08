/**
 * Geometría del bottom sheet del buscador, compartida entre el propio sheet
 * (`GooglePlacesSearchInteractive`) y los overlays del mapa que deben apoyarse encima sin quedar
 * tapados. El sheet sube y baja, así que su altura visible es la única referencia válida para
 * anclar la tarjeta de itinerario: si estas cifras vivieran duplicadas en dos archivos, cualquier
 * ajuste del sheet volvería a producir solapamientos.
 */

/** Estados del sheet tal como los publica `onSearchStateChange` ('neutral' == reposo). */
export type SearchSheetPublicState = 'hidden' | 'neutral' | 'expanded';

export interface SearchSheetLayoutInput {
  isDesktop: boolean;
  isTablet?: boolean;
  isLandscape: boolean;
  isSmallPhone: boolean;
}

/** Altura visible en reposo: cabecera + pestañas + campo de búsqueda + fila de origen. */
export function getSearchSheetPartialHeight({
  isDesktop,
  isLandscape,
  isSmallPhone,
}: SearchSheetLayoutInput): number {
  if (isDesktop) return 260;
  if (isLandscape) return isSmallPhone ? 150 : 168;
  return isSmallPhone ? 256 : 270;
}

/** Altura visible cuando el sheet está replegado (solo asoma el borde para volver a subirlo). */
export function getSearchSheetPeekHeight({ isLandscape }: SearchSheetLayoutInput): number {
  return isLandscape ? 56 : 64;
}

/**
 * Cuánto ocupa el sheet desde el borde inferior de la pantalla en cada estado. En `expanded` se
 * devuelve la altura de reposo a propósito: los overlays del mapa se ocultan mientras se busca, y
 * así no dan un salto al volver a `neutral`.
 */
export function getSearchSheetVisibleHeight(
  state: SearchSheetPublicState,
  layout: SearchSheetLayoutInput
): number {
  if (state === 'hidden') {
    return getSearchSheetPeekHeight(layout);
  }
  return getSearchSheetPartialHeight(layout);
}
