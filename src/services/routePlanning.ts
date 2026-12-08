/**
 * Utilidades geométricas de planificación: rumbo entre puntos, filtrado de paradas por dirección
 * hacia el destino y umbrales de proximidad («el usuario ya está en la parada»).
 *
 * El planificador de viajes en sí vive en `src/services/supabaseTransport.ts` (candidatos,
 * trasbordos y bajada) y el modelo del itinerario en `src/features/map/trip/`.
 */

import { haversineDistanceMeters } from '../utils/geo';

// ---------------------------------------------------------------------------
// Tipos de datos
// ---------------------------------------------------------------------------

export interface Coord {
  latitude: number;
  longitude: number;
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

/** Distancia a la parada por debajo de la cual su rumbo no significa nada. */
const AT_STOP_METERS = 150;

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
  // Con la parada a unos pasos, su rumbo es ruido del GPS: antes, quien estaba parado en ella
  // recibía el aviso de "sentido contrario" según para qué lado cayera el último metro.
  if (haversineDistanceMeters(origin, stop) <= AT_STOP_METERS) {
    return true;
  }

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
