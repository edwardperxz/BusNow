import { formatDuration, haversineDistanceMeters } from '../../../utils/geo';
import { getBusSegmentColor } from '../utils/segmentColors';
import { isBusLeg } from './types';
import type { TripLeg, TripPlan } from './types';
import type { TripGeometry } from './useTripPlanGeometry';

/** Una fila del itinerario, con todos los textos ya resueltos. El componente no traduce nada. */
export interface TripLegView {
  id: string;
  kind: 'walk' | 'bus';
  color: string;
  order: number;
  iconName: 'walk' | 'bus';
  /** "Camina 6 min" | "Ruta 5" */
  title: string;
  /** "hasta Parada Central" | "Central → Av. Obaldía" */
  subtitle: string;
  durationText: string;
  /** "450 m" en caminatas, "8 paradas" en buses. */
  distanceText: string;
  /**
   * Texto de la burbuja que sale al tocar el trazado en el mapa: SIEMPRE tiempo y distancia
   * ("6 min · 450 m"), en todos los tramos. Es un campo aparte de `distanceText` porque en los
   * buses la lista muestra paradas, no metros, y en el mapa lo que se pregunta es cuánto se tarda
   * y cuánto se recorre.
   */
  mapCalloutText: string;
  accessibilityLabel: string;
}

export interface TripSummaryView {
  durationText: string;
  walkText: string;
  transferText: string | null;
}

type Translate = (key: string) => string;

/** Rellena los `{marcadores}` a mano: `t` no admite interpolación en este proyecto. */
function fill(t: Translate, key: string, vars: Record<string, string>): string {
  return Object.entries(vars).reduce((acc, [name, value]) => acc.replace(`{${name}}`, value), t(key));
}

export function formatDistanceMeters(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

/** Longitud real de un trazo dibujado, sumando sus segmentos. */
function polylineLengthMeters(points: Array<{ latitude: number; longitude: number }>): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += haversineDistanceMeters(points[index - 1], points[index]);
  }
  return total;
}

/**
 * Distancia que se MUESTRA de un tramo. Cuando su geometría real ya está resuelta se usa la del
 * trazo dibujado, no la línea recta con la que decidió el planificador: así lo que el usuario lee
 * coincide con lo que ve en el mapa (una caminata "de 200 m" en recta puede medir 340 m por acera).
 */
function legDistanceMeters(leg: TripLeg, geometry: TripGeometry): number {
  const resolved = geometry[leg.id];
  if (resolved?.status === 'ready' && resolved.coordinates.length >= 2) {
    return polylineLengthMeters(resolved.coordinates);
  }
  return leg.distanceMeters;
}

export function buildTripLegViews(params: {
  plan: TripPlan;
  geometry: TripGeometry;
  t: Translate;
  walkColor: string;
}): TripLegView[] {
  const { plan, geometry, t, walkColor } = params;

  return plan.legs.map((leg) => {
    const distanceMeters = legDistanceMeters(leg, geometry);
    const durationText = formatDuration(Math.round(leg.durationSeconds));
    const mapCalloutText = `${durationText} · ${formatDistanceMeters(distanceMeters)}`;

    if (isBusLeg(leg)) {
      const stopsText =
        leg.stopCount > 0 ? fill(t, 'map.legStopsCount', { count: String(leg.stopCount) }) : '';
      const view: TripLegView = {
        id: leg.id,
        kind: 'bus',
        color: getBusSegmentColor(leg.route, leg.busIndex),
        order: leg.order,
        iconName: 'bus',
        title: leg.route.name,
        subtitle: `${leg.from.label} → ${leg.to.label}`,
        durationText,
        distanceText: stopsText,
        mapCalloutText,
        accessibilityLabel: fill(t, 'map.legAccessibility', {
          order: String(leg.order),
          description: `${fill(t, 'map.legTakeRoute', { route: leg.route.name })}. ${fill(t, 'map.legBoardAt', {
            stop: leg.from.label,
          })}. ${fill(t, 'map.legGetOffAt', { stop: leg.to.label })}.`,
        }),
      };
      return view;
    }

    const minutes = Math.max(1, Math.round(leg.durationSeconds / 60));
    const title = fill(t, 'map.legWalkMinutes', { minutes: String(minutes) });
    const subtitle =
      leg.role === 'finalWalk'
        ? t('map.legToDestination')
        : fill(t, 'map.legToStop', { stop: leg.to.label });

    const view: TripLegView = {
      id: leg.id,
      kind: 'walk',
      color: walkColor,
      order: leg.order,
      iconName: 'walk',
      title,
      subtitle,
      durationText,
      distanceText: formatDistanceMeters(distanceMeters),
      mapCalloutText,
      accessibilityLabel: fill(t, 'map.legAccessibility', {
        order: String(leg.order),
        description: `${title} ${subtitle}`,
      }),
    };
    return view;
  });
}

export function buildTripSummaryView(params: {
  plan: TripPlan;
  geometry: TripGeometry;
  t: Translate;
}): TripSummaryView {
  const { plan, geometry, t } = params;

  const walkMeters = plan.legs
    .filter((leg) => leg.kind === 'walk')
    .reduce((sum, leg) => sum + legDistanceMeters(leg, geometry), 0);

  return {
    durationText: formatDuration(Math.round(plan.totalDurationSeconds)),
    walkText:
      walkMeters > 0
        ? fill(t, 'map.tripTotalWalk', { distance: formatDistanceMeters(walkMeters) })
        : t('map.noWalkNeeded'),
    transferText:
      plan.transferCount > 0
        ? fill(t, 'map.transferCount', { count: String(plan.transferCount) })
        : t('map.tripNoTransfers'),
  };
}
