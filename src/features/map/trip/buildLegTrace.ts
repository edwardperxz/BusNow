import type { MapCoordinate } from '../types';
import type { RouteLeg } from '../../../services/supabaseTransport';

/**
 * Paradas por las que pasa el trazo de UN tramo de bus, en coordenadas.
 *
 * Movida sin cambios de lógica desde `MapSection.tsx`: se recorta el recorrido completo de la ruta
 * al intervalo abordaje → bajada. En el ÚLTIMO tramo se incluye una parada extra más allá de la de
 * bajada (`destIndex + 2`) para que el trazo vial tenga a dónde engancharse: `buildBusTrace` lo
 * recorta después en la proyección exacta de la parada de bajada. Sin ese margen, la línea
 * terminaría antes de la parada.
 */
export function buildLegTraceCoordinates(leg: RouteLeg, isLastLeg: boolean): MapCoordinate[] {
  const originIndex = leg.routeStops.findIndex((item) => item.stopId === leg.originStop.id);
  const destIndex = leg.routeStops.findIndex((item) => item.stopId === leg.destinationStop.id);
  const endIndex = isLastLeg ? Math.min(destIndex + 2, leg.routeStops.length) : destIndex + 1;
  const traceStops =
    originIndex >= 0 && destIndex >= 0
      ? leg.routeStops.slice(originIndex, endIndex).map((item) => item.stop)
      : leg.stopsOnPath;
  return traceStops
    .filter((stop) => Number.isFinite(Number(stop.lat)) && Number.isFinite(Number(stop.lng)))
    .map((stop) => ({ latitude: Number(stop.lat), longitude: Number(stop.lng) }));
}
