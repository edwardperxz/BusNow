import type { MapCoordinate } from '../types';
import { projectOntoPolyline } from '../../../utils/geo';

/** Parada de bajada: solo se necesitan sus coordenadas (pueden venir nulas de la BD). */
export interface AlightStopLike {
  lat?: number | null;
  lng?: number | null;
}

/**
 * Construye el trazo del bus tal como se dibuja en el mapa.
 *
 * Regla central: los buses SOLO paran en paradas, así que el trazo se ENGANCHA SIEMPRE hasta la
 * parada de bajada elegida por el servicio (`alightStop`), proyectada sobre el trazado — nunca se
 * corta en un punto suelto a mitad de vía. La caminata final arranca en el fin del trazo (la parada).
 *
 * Solo cuando NO hay una parada de bajada conocida se recorta en la proyección del destino (si queda
 * a una caminata razonable, ≤ `maxAlightWalkMeters`); si tampoco eso aplica, se conserva el trazo
 * completo sin recortar en medio.
 *
 * Función pura para poder verificar el enganche con pruebas de geometría (ver `__tests__`).
 */
export function buildBusTrace(
  routeCoordinates: MapCoordinate[],
  passengerPoint: MapCoordinate | null,
  alightStop: AlightStopLike | null | undefined,
  maxAlightWalkMeters: number
): MapCoordinate[] {
  if (!passengerPoint || routeCoordinates.length < 2) {
    return routeCoordinates;
  }

  // Enganche a la parada de bajada: el trazo termina en la proyección de la parada sobre el trazado.
  if (alightStop && Number.isFinite(Number(alightStop.lat)) && Number.isFinite(Number(alightStop.lng))) {
    const alightProjection = projectOntoPolyline(
      { latitude: Number(alightStop.lat), longitude: Number(alightStop.lng) },
      routeCoordinates
    );
    if (alightProjection) {
      return [
        ...routeCoordinates.slice(0, alightProjection.segmentIndex + 1),
        { latitude: alightProjection.latitude, longitude: alightProjection.longitude },
      ];
    }
  }

  // Sin parada de bajada conocida: se recorta en la proyección del destino solo si queda cerca.
  const projection = projectOntoPolyline(passengerPoint, routeCoordinates);
  if (projection && projection.distanceMeters <= maxAlightWalkMeters) {
    return [
      ...routeCoordinates.slice(0, projection.segmentIndex + 1),
      { latitude: projection.latitude, longitude: projection.longitude },
    ];
  }

  return routeCoordinates;
}
