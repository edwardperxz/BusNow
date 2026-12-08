/**
 * Reparto vertical de los elementos flotantes del mapa. Es aritmética pura y vive fuera de la
 * pantalla para poder comprobarla con tests: los solapamientos venían de constantes estimadas a ojo
 * que nadie podía verificar.
 *
 * De arriba abajo solo quedan tres cosas: columna de controles → tarjeta de viaje (ETA + itinerario
 * en una sola) → bottom sheet del buscador. Antes el ETA era una cuarta tarjeta flotante propia y
 * había que arbitrar quién cedía sitio a quién.
 */
import {
  getSearchSheetVisibleHeight,
  type SearchSheetLayoutInput,
  type SearchSheetPublicState,
} from '../../../components/searchSheetMetrics';
import { ELEMENT_GAP } from '../../../theme/overlayMetrics';

/** Por debajo de esto la línea de tiempo no cabe y la tarjeta se muestra colapsada. */
export const TRIP_CARD_MIN_TIMELINE_HEIGHT = 96;
/**
 * Alto de la tarjeta ya colapsada (solo cabecera). Es lo mínimo que ocupa en pantalla aunque el
 * reparto le dé cero: por eso hay que reservarlo, no ignorarlo.
 */
export const TRIP_CARD_COLLAPSED_HEIGHT = 132;
/**
 * Estimación de la cabecera para el primer fotograma, hasta que la tarjeta se mide a sí misma. Solo
 * decide si el chevron aparece en ese primer render; el reparto real usa la medida.
 */
export const TRIP_CARD_HEADER_ESTIMATE = 120;
/** Techo de la tarjeta: nunca debe comerse más de media pantalla, por muchos tramos que tenga. */
const TRIP_CARD_MAX_SCREEN_FRACTION = 0.5;

export interface MapOverlayLayoutInput {
  /** Alto del ÁREA DE MAPA, no el de la ventana: en iOS el safe area recorta ~90 px. */
  windowHeight: number;
  /** Borde superior útil: margen dentro del área de mapa, el mismo que usa la columna de controles. */
  safeTopOffset: number;
  /** Alto medido de la columna de controles (0 si está oculta). */
  controlsHeight: number;
  searchSheetState: SearchSheetPublicState;
  /** Con un viaje o ruta elegidos el buscador no se pinta: la tarjeta baja hasta el borde. */
  searchSheetAbsent?: boolean;
  device: SearchSheetLayoutInput;
}

export interface MapOverlayLayout {
  /** Altura visible del buscador desde el borde inferior. */
  searchSheetVisibleHeight: number;
  /** Coordenada Y donde termina la columna de controles. */
  controlsBottom: number;
  /** `bottom` de la tarjeta de viaje: se apoya sobre el buscador, que sube y baja. */
  tripCardBottomOffset: number;
  /** Alto máximo de la tarjeta de viaje en el hueco libre. */
  tripCardMaxHeight: number;
  /**
   * El hueco no da ni para la tarjeta colapsada: por poco que se le dé, ocupará
   * `TRIP_CARD_COLLAPSED_HEIGHT` y subirá hasta la banda de la columna de controles. En ese caso la
   * tarjeta se estrecha para caber A SU LADO en vez de pintarse encima (es lo que pasa en móvil
   * apaisado, donde el buscador y los controles casi se reparten la pantalla).
   */
  tripCardNeedsCompactWidth: boolean;
  /** El buscador está desplegado y tapa el mapa: la tarjeta se oculta. */
  searchSheetCoversMap: boolean;
}

export function computeMapOverlayLayout(input: MapOverlayLayoutInput): MapOverlayLayout {
  const { windowHeight, safeTopOffset, controlsHeight, searchSheetState, device } = input;

  const controlsBottom = safeTopOffset + controlsHeight;

  const searchSheetVisibleHeight = input.searchSheetAbsent
    ? 0
    : getSearchSheetVisibleHeight(searchSheetState, device);
  const tripCardBottomOffset = searchSheetVisibleHeight + ELEMENT_GAP;

  const freeHeight = windowHeight - (controlsBottom + ELEMENT_GAP) - tripCardBottomOffset;
  const tripCardMaxHeight = Math.max(
    0,
    Math.min(Math.round(windowHeight * TRIP_CARD_MAX_SCREEN_FRACTION), Math.floor(freeHeight))
  );

  return {
    searchSheetVisibleHeight,
    controlsBottom,
    tripCardBottomOffset,
    tripCardMaxHeight,
    tripCardNeedsCompactWidth: tripCardMaxHeight < TRIP_CARD_COLLAPSED_HEIGHT,
    searchSheetCoversMap: !input.searchSheetAbsent && searchSheetState === 'expanded',
  };
}
