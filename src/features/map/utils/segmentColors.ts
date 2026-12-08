import { getTheme, MapTrace } from '../../../styles/colors';

/**
 * Número de la ruta a partir de su nombre ("Ruta 3 – David" → 3). Sin número reconocible devuelve
 * `null` y el color se deriva de la posición del bus en el viaje.
 */
export function parseRouteNumber(routeName: string): number | null {
  const match = /\d+/.exec(routeName ?? '');
  if (!match) {
    return null;
  }
  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function getTraceColor(routeNumber: number): string {
  return MapTrace.bus[(routeNumber - 1) % MapTrace.bus.length];
}

/**
 * Color de un tramo de bus: SIEMPRE el de su ruta, no el de su posición en el viaje. Así la Ruta 3
 * se ve del mismo color en el mapa, en el itinerario y en la lista de rutas, que es lo que permite
 * relacionar de un vistazo el trazo con el bus que hay que tomar.
 */
export function getBusSegmentColor(route: { id: string; name: string }, busIndex: number): string {
  const routeNumber = parseRouteNumber(route.name);
  if (routeNumber !== null) {
    return getTraceColor(routeNumber);
  }
  // Sin número en el nombre: paleta estable por posición, para que dos buses del mismo viaje no
  // compartan color.
  return getTraceColor(busIndex + 1);
}

/** Color de los tramos a pie: gris neutro del tema, como en Google Maps. */
export function getWalkSegmentColor(colors: ReturnType<typeof getTheme>): string {
  return colors.gray600;
}
