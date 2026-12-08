import { distanceToPolylineMeters } from '../../../utils/geo';
import { decodePolyline } from '../../../utils/polyline';
import type { MapCoordinate } from '../types';

/**
 * Ruta cuyo trazado pasa más cerca del punto, usando el trazado que ya trae la lista de rutas: no
 * hace falta pedir el detalle de cada una. Las rutas sin trazado no participan.
 */
export function nearestRouteByShape(
  point: MapCoordinate,
  routes: Array<{ id: string; geometryPolyline?: string }>,
): string | null {
  let best: { id: string; meters: number } | null = null;

  for (const route of routes) {
    if (!route.geometryPolyline) continue;
    let coordinates: MapCoordinate[];
    try {
      coordinates = decodePolyline(route.geometryPolyline);
    } catch {
      continue;
    }
    if (coordinates.length < 2) continue;

    const meters = distanceToPolylineMeters(point, coordinates);
    if (!best || meters < best.meters) best = { id: route.id, meters };
  }

  return best?.id ?? null;
}
