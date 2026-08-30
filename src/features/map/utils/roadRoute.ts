import type { MapCoordinate } from '../types';
import { decodePolyline } from '../../../utils/polyline';
import { getRoadDirectionsThroughWaypoints } from '../../../services/mapProviders';
import { isDecodedPolylineNearStops } from './polylineValidation';

export interface ResolveRoadRouteParams {
  /** Paradas por las que debe pasar el trazado (en orden). */
  stops: MapCoordinate[];
  /** Polyline codificada almacenada de la ruta (opcional). */
  encodedPolyline?: string | null;
}

/**
 * Trazado de una ruta de bus siguiendo las carreteras (no líneas rectas):
 *   1. Usa la polyline almacenada SOLO si es válida y coherente con las paradas.
 *   2. Si es corrupta o no existe, la traza por carretera con OSRM pasando por las paradas.
 *   3. Si OSRM falla, cae a la línea recta entre paradas.
 *
 * Extraída de `useRoadRouteCoordinates` para poder resolver N tramos de bus desde un solo efecto
 * (la hidratación del itinerario) sin necesitar un hook por tramo. El hook queda como envoltorio,
 * así que el mapa de rutas y el mapa principal siguen usando exactamente la misma lógica.
 */
export async function resolveRoadRouteCoordinates({
  stops,
  encodedPolyline,
}: ResolveRoadRouteParams): Promise<MapCoordinate[]> {
  if (encodedPolyline) {
    try {
      const decoded = decodePolyline(encodedPolyline);
      if (decoded.length >= 2 && (stops.length < 2 || isDecodedPolylineNearStops(decoded, stops))) {
        return decoded;
      }
    } catch {
      // Polyline inválida: se recurre a OSRM con las paradas.
    }
  }

  if (stops.length < 2) {
    return stops;
  }

  try {
    const directions = await getRoadDirectionsThroughWaypoints({ waypoints: stops, profile: 'driving' });
    return decodePolyline(directions.polyline);
  } catch (error) {
    console.warn('[Map] No se pudo trazar la ruta por carretera. Usando línea directa.', error);
    return stops;
  }
}
