// Flota simulada de la demo: la posición de cada bus depende solo del reloj, así que todas las
// pantallas ven lo mismo y la simulación sigue "en marcha" aunque nadie la esté mirando.
import { haversineDistanceMeters, projectOntoPolyline } from '../utils/geo';

export interface Point {
  latitude: number;
  longitude: number;
}

/** 25 km/h, un promedio creíble para un bus con paradas. */
export const BUS_METERS_PER_SECOND = 7;
/** Separación entre buses: unos 14 minutos. */
export const BUS_SPACING_METERS = 6000;
const SECONDS_PER_STOP = 20;
const PAST_STOP_TOLERANCE_METERS = 50;

export function pathLength(path: Point[]): number {
  return path.slice(1).reduce((total, point, i) => total + haversineDistanceMeters(path[i], point), 0);
}

function pointAt(path: Point[], meters: number): Point {
  let left = meters;
  for (let i = 1; i < path.length; i += 1) {
    const step = haversineDistanceMeters(path[i - 1], path[i]);
    if (left <= step && step > 0) {
      const ratio = left / step;
      return {
        latitude: path[i - 1].latitude + (path[i].latitude - path[i - 1].latitude) * ratio,
        longitude: path[i - 1].longitude + (path[i].longitude - path[i - 1].longitude) * ratio,
      };
    }
    left -= step;
  }
  return path[path.length - 1];
}

/**
 * Buses en servicio sobre un recorrido en el instante `nowMs`. Siempre hay uno esperando en la
 * salida, así que toda parada tiene un bus en camino. El índice identifica a cada bus.
 */
export function busesOnPath(path: Point[], nowMs: number): Array<Point & { index: number }> {
  if (path.length < 2) return [];
  const length = pathLength(path);
  const count = Math.ceil(length / BUS_SPACING_METERS) + 1;
  const cycle = count * BUS_SPACING_METERS;
  const travelled = (nowMs / 1000) * BUS_METERS_PER_SECOND;

  return Array.from({ length: count }, (_, index) => ({
    index,
    // Negativo: todavía esperando en la terminal.
    along: ((travelled + index * BUS_SPACING_METERS) % cycle) - BUS_SPACING_METERS,
  }))
    .filter((bus) => bus.along <= length)
    .map((bus) => ({ index: bus.index, ...pointAt(path, Math.max(0, bus.along)) }));
}

/** Tiempo de llegada medido sobre el recorrido; sin recorrido, en línea recta con un margen. */
export function estimateArrival(bus: Point, stop: Point, path: Point[], stopsAhead = 0) {
  const busOnPath = path.length >= 2 ? projectOntoPolyline(bus, path) : null;
  const stopOnPath = path.length >= 2 ? projectOntoPolyline(stop, path) : null;
  const onPath = busOnPath && stopOnPath;
  const delta = onPath ? stopOnPath.alongMeters - busOnPath.alongMeters : haversineDistanceMeters(bus, stop) * 1.3;
  const distanceMeters = Math.max(0, Math.round(delta));

  return {
    busPassed: delta < -PAST_STOP_TOLERANCE_METERS,
    distanceMeters,
    durationSeconds: Math.max(1, Math.round(distanceMeters / BUS_METERS_PER_SECOND) + stopsAhead * SECONDS_PER_STOP),
  };
}
