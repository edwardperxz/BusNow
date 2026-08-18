import { haversineDistanceMeters, projectOntoPolyline } from '../../../utils/geo';
import type { BusLocation } from '../../../services/firebaseBusTracking';
import type { MapCoordinate } from '../types';
import { STATIC_BUS_ID_PREFIX } from '../constants';

// Un bus puede estar hasta ligeramente pasada la parada (GPS impreciso, semáforo justo en la
// parada) y aun así considerarse "acercándose". Tolerancia en metros a lo largo del trazado.
const PAST_STOP_TOLERANCE_METERS = 50;

// Antigüedad máxima del último reporte para confiar en la posición del bus.
const DEFAULT_MAX_AGE_MS = 120_000;

export interface SelectBusResult {
  busId: string;
  // true: el bus aún no rebasó la parada de abordaje y se dirige hacia ella.
  // false: no había ningún bus antes de la parada; se devolvió el más cercano como último recurso.
  approaching: boolean;
}

interface SelectBusParams {
  buses: BusLocation[];
  boardingStop: MapCoordinate;
  routeCoordinates: MapCoordinate[];
  maxAgeMs?: number;
  now?: number;
}

/**
 * Elige, entre los buses activos de una ruta, el más relevante para responder
 * "¿cuándo llega el bus a mi parada de abordaje?".
 *
 * Se asume que `buses` ya viene filtrado por la ruta correcta (la suscripción de Firestore lo
 * hace) y que `routeCoordinates` está ordenada origen→destino. La posición sobre el trazado
 * (`alongMeters`) permite descartar buses que ya pasaron la parada y preferir el que está justo
 * por detrás (llegará antes).
 */
export function selectBusTowardStop({
  buses,
  boardingStop,
  routeCoordinates,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  now = Date.now(),
}: SelectBusParams): SelectBusResult | null {
  const freshBuses = buses.filter(
    (bus) =>
      Number.isFinite(bus.latitude) &&
      Number.isFinite(bus.longitude) &&
      bus.status !== 'inactive' &&
      // Los buses estáticos sintéticos (MVP) no envejecen: su posición es fija por diseño.
      (bus.busId.startsWith(STATIC_BUS_ID_PREFIX) || now - bus.updatedAt <= maxAgeMs)
  );

  if (freshBuses.length === 0) {
    return null;
  }

  // Sin trazado utilizable no se puede razonar sobre dirección: se cae al bus más cercano.
  if (routeCoordinates.length < 2) {
    const nearest = pickNearestBus(freshBuses, boardingStop);
    return nearest ? { busId: nearest.busId, approaching: false } : null;
  }

  const boardingProjection = projectOntoPolyline(boardingStop, routeCoordinates);
  if (!boardingProjection) {
    const nearest = pickNearestBus(freshBuses, boardingStop);
    return nearest ? { busId: nearest.busId, approaching: false } : null;
  }

  const boardingAlong = boardingProjection.alongMeters;

  // Buses que aún no rebasaron la parada (posición sobre el trazado <= parada + tolerancia).
  const approachingBuses = freshBuses
    .map((bus) => {
      const projection = projectOntoPolyline({ latitude: bus.latitude, longitude: bus.longitude }, routeCoordinates);
      return projection ? { bus, alongMeters: projection.alongMeters } : null;
    })
    .filter((entry): entry is { bus: BusLocation; alongMeters: number } => entry !== null)
    .filter((entry) => entry.alongMeters <= boardingAlong + PAST_STOP_TOLERANCE_METERS);

  if (approachingBuses.length > 0) {
    // El de mayor `alongMeters` es el que está más cerca por detrás de la parada → llega antes.
    const best = approachingBuses.reduce((a, b) => (b.alongMeters > a.alongMeters ? b : a));
    return { busId: best.bus.busId, approaching: true };
  }

  // Todos rebasaron la parada: se devuelve el más cercano como último recurso.
  const nearest = pickNearestBus(freshBuses, boardingStop);
  return nearest ? { busId: nearest.busId, approaching: false } : null;
}

/**
 * ¿Todos los buses activos de la ruta ya rebasaron la parada de abordaje?
 *
 * Devuelve `true` SOLO cuando hay información direccional fiable: existen buses frescos, el trazado
 * es utilizable y la parada se puede proyectar sobre él, pero ninguno de los buses está por detrás
 * de la parada (todos con `alongMeters > parada + tolerancia`). En ese caso el bus "ya se fue" y la
 * ruta no puede ofrecer un ETA válido de abordaje.
 *
 * Devuelve `false` cuando no se puede afirmar con certeza: no hay buses, no hay trazado, la parada
 * no proyecta, o al menos un bus aún se aproxima. Nunca marca "pasó" por falta de datos.
 */
export function allBusesPassedStop({
  buses,
  boardingStop,
  routeCoordinates,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  now = Date.now(),
}: SelectBusParams): boolean {
  const freshBuses = buses.filter(
    (bus) =>
      Number.isFinite(bus.latitude) &&
      Number.isFinite(bus.longitude) &&
      bus.status !== 'inactive' &&
      (bus.busId.startsWith(STATIC_BUS_ID_PREFIX) || now - bus.updatedAt <= maxAgeMs)
  );

  // Sin buses o sin trazado utilizable no hay base para afirmar que "ya pasó".
  if (freshBuses.length === 0 || routeCoordinates.length < 2) {
    return false;
  }

  const boardingProjection = projectOntoPolyline(boardingStop, routeCoordinates);
  if (!boardingProjection) {
    return false;
  }

  const boardingAlong = boardingProjection.alongMeters;

  const projectedAlong = freshBuses
    .map((bus) => projectOntoPolyline({ latitude: bus.latitude, longitude: bus.longitude }, routeCoordinates))
    .filter((projection): projection is NonNullable<typeof projection> => projection !== null)
    .map((projection) => projection.alongMeters);

  // Si ningún bus proyecta sobre el trazado, no hay información direccional: no se afirma nada.
  if (projectedAlong.length === 0) {
    return false;
  }

  // "Ya pasó" = ninguno de los buses proyectados está por detrás de la parada (+ tolerancia).
  return projectedAlong.every((alongMeters) => alongMeters > boardingAlong + PAST_STOP_TOLERANCE_METERS);
}

/**
 * Cuántas paradas de la ruta quedan entre el bus y la parada de abordaje.
 *
 * El backend suma un tiempo de detención por cada una: un bus a 800 m que debe parar cuatro veces
 * no llega cuando dice el ruteo puro. Se cuentan las paradas estrictamente por delante del bus y
 * antes (o justo en) la de abordaje, usando la posición sobre el trazado para no confundir paradas
 * cercanas en línea recta que en realidad pertenecen al tramo de vuelta.
 *
 * Devuelve 0 cuando no hay información suficiente (sin trazado, sin proyección): es el valor
 * neutro, preferible a inflar el ETA con una suposición.
 */
export function countStopsBetween({
  stops,
  busLocation,
  boardingStop,
  routeCoordinates,
}: {
  stops: MapCoordinate[];
  busLocation: MapCoordinate;
  boardingStop: MapCoordinate;
  routeCoordinates: MapCoordinate[];
}): number {
  if (stops.length === 0 || routeCoordinates.length < 2) {
    return 0;
  }

  const busProjection = projectOntoPolyline(busLocation, routeCoordinates);
  const boardingProjection = projectOntoPolyline(boardingStop, routeCoordinates);
  if (!busProjection || !boardingProjection) {
    return 0;
  }

  const busAlong = busProjection.alongMeters;
  const boardingAlong = boardingProjection.alongMeters;
  if (boardingAlong <= busAlong) {
    return 0;
  }

  return stops.reduce((count, stop) => {
    const projection = projectOntoPolyline(stop, routeCoordinates);
    if (!projection) {
      return count;
    }
    const along = projection.alongMeters;
    // La parada de abordaje no cuenta como detención intermedia: el bus llega, no arranca de nuevo.
    return along > busAlong && along < boardingAlong - PAST_STOP_TOLERANCE_METERS ? count + 1 : count;
  }, 0);
}

function pickNearestBus(buses: BusLocation[], target: MapCoordinate): BusLocation | null {
  if (buses.length === 0) {
    return null;
  }

  return buses.reduce((closest, bus) => {
    const closestDistance = haversineDistanceMeters(
      { latitude: closest.latitude, longitude: closest.longitude },
      target
    );
    const busDistance = haversineDistanceMeters({ latitude: bus.latitude, longitude: bus.longitude }, target);
    return busDistance < closestDistance ? bus : closest;
  });
}
