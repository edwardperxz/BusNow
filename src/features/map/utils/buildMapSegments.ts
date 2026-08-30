import type { MapCoordinate } from '../types';
import type { TripMapSegment } from '../components/OpenFreeMapView.types';
import type { TripPlan } from '../trip/types';
import type { TripGeometry } from '../trip/useTripPlanGeometry';
import { isBusLeg } from '../trip/types';
import { getBusSegmentColor } from './segmentColors';

/** Referencias vacías compartidas: mantienen la identidad de props entre renders. */
export const EMPTY_SEGMENTS: TripMapSegment[] = [];
export const EMPTY_COORDINATES: MapCoordinate[] = [];

/**
 * Traduce el itinerario a los tramos que dibuja el mapa: color por RUTA (no por posición), número
 * de orden y coordenadas recortadas por la animación de dibujado. `fullCoordinates` conserva el
 * trazo completo para los elementos que no deben moverse mientras la línea se dibuja (número de
 * orden, extremos) y para el encuadre.
 *
 * `previous` permite reutilizar el objeto anterior de un tramo cuando nada suyo ha cambiado. Durante
 * el dibujado progresivo solo se mueve UN tramo por paso: sin esta reutilización, cada paso creaba
 * objetos nuevos para todos los tramos y el motor de mapas volvía a procesar el trazado entero
 * (miles de puntos) varias veces por segundo. De ahí venía buena parte del tirón.
 */
export function buildMapSegments(params: {
  plan: TripPlan | null;
  geometry: TripGeometry;
  visibleById: Record<string, MapCoordinate[]>;
  isAnimating: boolean;
  walkColor: string;
  previous: TripMapSegment[];
}): TripMapSegment[] {
  const { plan, geometry, visibleById, isAnimating, walkColor, previous } = params;
  if (!plan) {
    return EMPTY_SEGMENTS;
  }

  const previousById = new Map(previous.map((segment) => [segment.id, segment]));
  let changed = previous.length !== plan.legs.length;

  const segments = plan.legs
    .map<TripMapSegment | null>((leg) => {
      const fullCoordinates = geometry[leg.id]?.coordinates ?? [];
      if (fullCoordinates.length < 2) {
        changed = true;
        return null;
      }
      const coordinates = isAnimating ? visibleById[leg.id] ?? EMPTY_COORDINATES : fullCoordinates;
      const next: TripMapSegment = {
        id: leg.id,
        kind: leg.kind,
        coordinates,
        fullCoordinates,
        color: isBusLeg(leg) ? getBusSegmentColor(leg.route, leg.busIndex) : walkColor,
        order: leg.order,
        routeName: isBusLeg(leg) ? leg.route.name : null,
        startLabel: leg.from.label,
        endLabel: leg.to.label,
      };

      const before = previousById.get(leg.id);
      if (
        before &&
        before.coordinates === next.coordinates &&
        before.fullCoordinates === next.fullCoordinates &&
        before.color === next.color &&
        before.order === next.order &&
        before.kind === next.kind &&
        before.startLabel === next.startLabel &&
        before.endLabel === next.endLabel
      ) {
        return before;
      }
      changed = true;
      return next;
    })
    .filter((segment): segment is TripMapSegment => segment !== null);

  // Ni un solo tramo cambió: se devuelve la lista anterior para que el mapa no vea props nuevas.
  return changed ? segments : previous;
}
