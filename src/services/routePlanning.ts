/**
 * Servicio de planificación de rutas con soporte para:
 * - Filtrado de paradas por dirección hacia el destino
 * - Caminata opcional (solo cuando es necesaria)
 * - Transbordos entre múltiples rutas
 * - Segmentos de ruta claros: [Caminata] → [Bus A] → [Transbordo] → [Bus B] → [Destino]
 */

import { haversineDistanceMeters } from '../utils/geo';

// ---------------------------------------------------------------------------
// Tipos de datos
// ---------------------------------------------------------------------------

export interface Coord {
  latitude: number;
  longitude: number;
}

export interface TransportStop {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
}

export interface TransportRoute {
  id: string;
  name: string;
  origin: string;
  destination: string;
  polyline: string | null;
}

export interface RouteStop {
  routeId: string;
  stopId: string;
  stopOrder: number;
  stop: TransportStop;
}

/** Umbral de proximidad (metros) para considerar que el usuario "ya está en la parada" */
const STOP_PROXIMITY_THRESHOLD_METERS = 50;

/** Umbral de proximidad (metros) para considerar que el destino "está en la parada" */
const DESTINATION_PROXIMITY_THRESHOLD_METERS = 50;

/** Ángulo máximo (grados) entre el vector origen→destino y origen→parada para considerar la parada como válida */
const MAX_DIRECTION_ANGLE_DEGREES = 90;

// ---------------------------------------------------------------------------
// Utilidades de geometría
// ---------------------------------------------------------------------------

/**
 * Calcula el bearing (rumbo) desde un punto hasta otro en grados (0-360).
 * 0° = Norte, 90° = Este, 180° = Sur, 270° = Oeste
 */
export function calculateBearing(from: Coord, to: Coord): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;

  const lat1 = toRad(from.latitude);
  const lat2 = toRad(to.latitude);
  const dLon = toRad(to.longitude - from.longitude);

  const x = Math.sin(dLon) * Math.cos(lat2);
  const y = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  const bearing = toDeg(Math.atan2(x, y));
  return (bearing + 360) % 360;
}

/**
 * Calcula la diferencia angular entre dos bearings (0-180).
 */
export function bearingDifference(bearing1: number, bearing2: number): number {
  const diff = Math.abs(bearing1 - bearing2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Determina si una parada está en la dirección general desde el origen hacia el destino.
 * Si el ángulo entre el vector origen→destino y origen→parada es mayor a 90°,
 * la parada está en dirección opuesta y se descarta.
 */
export function isStopInDirection(
  origin: Coord,
  destination: Coord,
  stop: Coord
): boolean {
  const bearingToDestination = calculateBearing(origin, destination);
  const bearingToStop = calculateBearing(origin, stop);
  const angleDiff = bearingDifference(bearingToDestination, bearingToStop);

  return angleDiff <= MAX_DIRECTION_ANGLE_DEGREES;
}

/**
 * Filtra paradas que están en la dirección general desde el origen hacia el destino.
 * Descarta paradas que estén en dirección opuesta (> 90° del bearing al destino).
 */
export function filterStopsByDirection<T extends { lat: number | null; lng: number | null }>(
  stops: T[],
  origin: Coord,
  destination: Coord
): T[] {
  return stops.filter((stop) => {
    if (stop.lat === null || stop.lng === null) return false;
    const stopCoord: Coord = { latitude: stop.lat, longitude: stop.lng };
    return isStopInDirection(origin, destination, stopCoord);
  });
}

/**
 * Verifica si el usuario está lo suficientemente cerca de una parada
 * como para no necesitar caminar hasta ella.
 */
export function isUserAtStop(userLocation: Coord, stopLocation: Coord, thresholdMeters: number = STOP_PROXIMITY_THRESHOLD_METERS): boolean {
  return haversineDistanceMeters(userLocation, stopLocation) <= thresholdMeters;
}

/**
 * Verifica si el destino está lo suficientemente cerca de una parada
 * como para no necesitar caminar desde ella.
 */
export function isDestinationAtStop(destination: Coord, stopLocation: Coord, thresholdMeters: number = DESTINATION_PROXIMITY_THRESHOLD_METERS): boolean {
  return haversineDistanceMeters(destination, stopLocation) <= thresholdMeters;
}

// ---------------------------------------------------------------------------
// Tipos de segmentos de ruta
// ---------------------------------------------------------------------------

/** Tipo de segmento de ruta */
export type SegmentType = 'walking' | 'bus';

/** Un segmento individual de una ruta completa */
export interface RouteSegment {
  type: SegmentType;
  from: Coord;
  to: Coord;
  /** Nombre o descripción del punto de inicio */
  fromName?: string;
  /** Nombre o descripción del punto de destino */
  toName?: string;
  /** Ruta de bus aplicada (solo para segmentos de tipo 'bus') */
  route?: TransportRoute;
  /** Duración estimada en segundos */
  duration: number;
  /** Distancia en metros */
  distance: number;
}

/** Resultado de una ruta completa con todos sus segmentos */
export interface FullRouteResult {
  /** Segmentos de la ruta en orden */
  segments: RouteSegment[];
  /** Duración total estimada en segundos */
  totalDuration: number;
  /** Distancia total en metros */
  totalDistance: number;
  /** Número de transbordos */
  transferCount: number;
  /** Ruta principal (primera ruta de bus) */
  primaryRoute?: TransportRoute;
}

/** Velocidad promedio de caminata (m/s) ~ 1.4 m/s = 5 km/h */
const WALKING_SPEED_MPS = 1.4;

/**
 * Calcula la duración estimada de caminata en segundos basada en la distancia.
 */
export function estimateWalkingDuration(distanceMeters: number): number {
  return distanceMeters / WALKING_SPEED_MPS;
}

// ---------------------------------------------------------------------------
// Funciones públicas de planificación
// ---------------------------------------------------------------------------

/**
 * Calcula si se necesita un segmento de caminata desde el origen hasta una parada.
 * Retorna null si el usuario ya está en la parada (distancia < 50m).
 */
export function calculateWalkingSegmentToStop(
  userLocation: Coord,
  stop: TransportStop,
  directionFilter?: { origin: Coord; destination: Coord }
): RouteSegment | null {
  if (stop.lat === null || stop.lng === null) {
    return null;
  }

  const stopCoord: Coord = { latitude: stop.lat, longitude: stop.lng };

  // Verificar dirección si se proporciona filtro
  if (directionFilter) {
    if (!isStopInDirection(directionFilter.origin, directionFilter.destination, stopCoord)) {
      return null; // La parada está en dirección opuesta
    }
  }

  const distance = haversineDistanceMeters(userLocation, stopCoord);

  // Si el usuario ya está en la parada, no se necesita caminar
  if (distance <= STOP_PROXIMITY_THRESHOLD_METERS) {
    return null;
  }

  return {
    type: 'walking',
    from: userLocation,
    to: stopCoord,
    fromName: 'Tu ubicación',
    toName: stop.name,
    duration: estimateWalkingDuration(distance),
    distance,
  };
}

/**
 * Calcula si se necesita un segmento de caminata desde una parada hasta el destino.
 * Retorna null si el destino está en la parada (distancia < 50m).
 */
export function calculateWalkingSegmentFromStop(
  stop: TransportStop,
  destination: Coord
): RouteSegment | null {
  if (stop.lat === null || stop.lng === null) {
    return null;
  }

  const stopCoord: Coord = { latitude: stop.lat, longitude: stop.lng };
  const distance = haversineDistanceMeters(stopCoord, destination);

  // Si el destino está en la parada, no se necesita caminar
  if (distance <= DESTINATION_PROXIMITY_THRESHOLD_METERS) {
    return null;
  }

  return {
    type: 'walking',
    from: stopCoord,
    to: destination,
    fromName: stop.name,
    toName: 'Destino',
    duration: estimateWalkingDuration(distance),
    distance,
  };
}

/**
 * Calcula un segmento de caminata entre dos puntos arbitrarios (para transbordos).
 */
export function calculateWalkingSegment(
  from: Coord,
  to: Coord,
  fromName?: string,
  toName?: string
): RouteSegment {
  const distance = haversineDistanceMeters(from, to);
  return {
    type: 'walking',
    from,
    to,
    fromName: fromName || 'Punto anterior',
    toName: toName || 'Punto siguiente',
    duration: estimateWalkingDuration(distance),
    distance,
  };
}

/**
 * Calcula un segmento de bus entre dos paradas en una ruta.
 */
export function calculateBusSegment(
  route: TransportRoute,
  fromStop: TransportStop,
  toStop: TransportStop,
  duration: number,
  distance: number
): RouteSegment {
  const fromCoord: Coord = { latitude: fromStop.lat ?? 0, longitude: fromStop.lng ?? 0 };
  const toCoord: Coord = { latitude: toStop.lat ?? 0, longitude: toStop.lng ?? 0 };

  return {
    type: 'bus',
    from: fromCoord,
    to: toCoord,
    fromName: fromStop.name,
    toName: toStop.name,
    route,
    duration,
    distance,
  };
}

/**
 * Calcula una ruta completa desde un origen hasta un destino,
 * considerando paradas de inicio, rutas disponibles y paradas de destino.
 *
 * Esta función es el punto de entrada principal para calcular rutas con:
 * - Filtrado de paradas por dirección
 * - Caminata solo cuando es necesaria
 * - Soporte para transbordos
 */
export function calculateFullRoute(
  origin: Coord,
  destination: Coord,
  options: {
    /** Paradas disponibles ordenadas por la ruta */
    orderedRouteStops: RouteStop[];
    /** Ruta de transporte */
    route: TransportRoute;
    /** Duración estimada del segmento de bus en segundos */
    busDurationSeconds: number;
    /** Distancia estimada del segmento de bus en metros */
    busDistanceMeters: number;
    /** Parada de origen seleccionada */
    originStop?: TransportStop;
    /** Parada de destino seleccionada */
    destinationStop?: TransportStop;
  }
): FullRouteResult {
  const segments: RouteSegment[] = [];
  let totalDuration = 0;
  let totalDistance = 0;

  // 1. Caminata inicial (solo si es necesaria)
  if (options.originStop) {
    const walkSegment = calculateWalkingSegmentToStop(origin, options.originStop, {
      origin,
      destination,
    });
    if (walkSegment) {
      segments.push(walkSegment);
      totalDuration += walkSegment.duration;
      totalDistance += walkSegment.distance;
    }
  }

  // 2. Segmento de bus
  const originStop = options.originStop ?? options.orderedRouteStops[0]?.stop;
  const destinationStop = options.destinationStop ?? [...options.orderedRouteStops].reverse().find(
    (s) => s.stop.lat !== null && s.stop.lng !== null
  )?.stop;

  if (originStop && destinationStop) {
    const busSegment = calculateBusSegment(
      options.route,
      originStop,
      destinationStop,
      options.busDurationSeconds,
      options.busDistanceMeters
    );
    segments.push(busSegment);
    totalDuration += busSegment.duration;
    totalDistance += busSegment.distance;

    // 3. Caminata final (solo si es necesaria)
    const walkSegment = calculateWalkingSegmentFromStop(destinationStop, destination);
    if (walkSegment) {
      segments.push(walkSegment);
      totalDuration += walkSegment.duration;
      totalDistance += walkSegment.distance;
    }
  }

  return {
    segments,
    totalDuration,
    totalDistance,
    transferCount: 0, // Sin transbordos en este caso básico
    primaryRoute: options.route,
  };
}

/**
 * Calcula una ruta con transbordo entre dos rutas.
 *
 * Retorna los segmentos: [Caminata inicial] → [Ruta A] → [Caminata transbordo] → [Ruta B] → [Caminata final]
 */
export function calculateRouteWithTransfer(
  origin: Coord,
  destination: Coord,
  options: {
    routeA: TransportRoute;
    routeB: TransportRoute;
    originStopA: TransportStop;
    transferStopA: TransportStop; // Donde se baja de Ruta A
    transferStopB: TransportStop; // Donde se sube a Ruta B (puede ser diferente parada)
    destinationStopB: TransportStop;
    durationA: number;
    distanceA: number;
    durationB: number;
    distanceB: number;
  }
): FullRouteResult {
  const segments: RouteSegment[] = [];
  let totalDuration = 0;
  let totalDistance = 0;

  // 1. Caminata inicial a Ruta A (solo si es necesaria)
  const initialWalk = calculateWalkingSegmentToStop(origin, options.originStopA, {
    origin,
    destination,
  });
  if (initialWalk) {
    segments.push(initialWalk);
    totalDuration += initialWalk.duration;
    totalDistance += initialWalk.distance;
  }

  // 2. Segmento de Ruta A
  const busSegmentA = calculateBusSegment(
    options.routeA,
    options.originStopA,
    options.transferStopA,
    options.durationA,
    options.distanceA
  );
  segments.push(busSegmentA);
  totalDuration += busSegmentA.duration;
  totalDistance += busSegmentA.distance;

  // 3. Caminata de transbordo (si las paradas son diferentes)
  const transferCoordA: Coord = {
    latitude: options.transferStopA.lat ?? 0,
    longitude: options.transferStopA.lng ?? 0
  };
  const transferCoordB: Coord = {
    latitude: options.transferStopB.lat ?? 0,
    longitude: options.transferStopB.lng ?? 0
  };

  const transferDistance = haversineDistanceMeters(transferCoordA, transferCoordB);
  if (transferDistance > STOP_PROXIMITY_THRESHOLD_METERS) {
    const transferWalk = calculateWalkingSegment(
      transferCoordA,
      transferCoordB,
      options.transferStopA.name,
      options.transferStopB.name
    );
    segments.push(transferWalk);
    totalDuration += transferWalk.duration;
    totalDistance += transferWalk.distance;
  }

  // 4. Segmento de Ruta B
  const busSegmentB = calculateBusSegment(
    options.routeB,
    options.transferStopB,
    options.destinationStopB,
    options.durationB,
    options.distanceB
  );
  segments.push(busSegmentB);
  totalDuration += busSegmentB.duration;
  totalDistance += busSegmentB.distance;

  // 5. Caminata final (solo si es necesaria)
  const finalWalk = calculateWalkingSegmentFromStop(options.destinationStopB, destination);
  if (finalWalk) {
    segments.push(finalWalk);
    totalDuration += finalWalk.duration;
    totalDistance += finalWalk.distance;
  }

  return {
    segments,
    totalDuration,
    totalDistance,
    transferCount: 1,
    primaryRoute: options.routeA,
  };
}
