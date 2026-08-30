import type { MapCoordinate } from '../types';
import type {
  DestinationRouteSuggestion,
  TransportStop,
} from '../../../services/supabaseTransport';
import { haversineDistanceMeters } from '../../../utils/geo';
import { DESTINATION_RADIUS_METERS, SAME_STREET_RADIUS_METERS } from '../constants';
import type { BusLeg, TripEndpoint, TripLeg, TripPlan, WalkLeg } from './types';

// Misma velocidad peatonal que `buildTransferWalk` en `supabaseTransport.ts`: dos velocidades
// distintas harían que el panel contradijera al planificador.
const WALKING_SPEED_MPS = 1.4;

/** Duración de una caminata; mínimo 30 s para que un tramo diminuto no se anuncie como "0 min". */
function walkSeconds(distanceMeters: number): number {
  return Math.max(30, distanceMeters / WALKING_SPEED_MPS);
}

function stopCoordinate(stop: TransportStop): MapCoordinate {
  return { latitude: Number(stop.lat), longitude: Number(stop.lng) };
}

function stopEndpoint(stop: TransportStop): TripEndpoint {
  return { coordinate: stopCoordinate(stop), kind: 'stop', label: stop.name, stopId: stop.id };
}

export interface BuildTripPlanInput {
  suggestion: DestinationRouteSuggestion;
  /** Ubicación (o punto de origen manual) del pasajero. */
  origin: MapCoordinate;
  /** Destino REAL buscado por el usuario, no la parada de bajada. */
  destination: MapCoordinate;
  labels: {
    /** "Tu ubicación" ya traducido. */
    origin: string;
    /** Nombre del lugar buscado. */
    destination: string;
    /** "Bájate aquí" ya traducido, para la bajada sin parada formal. */
    alightPoint: string;
  };
}

/**
 * Convierte la sugerencia del planificador en el itinerario puerta a puerta que se dibuja y se
 * lista: caminata al abordaje → bus(es) con sus caminatas de trasbordo → caminata al destino.
 *
 * Función PURA (sin React ni red): las reglas que antes estaban repartidas en efectos de
 * `MapSection` quedan aquí, en un solo sitio verificable, y sin techo de 3 buses.
 */
export function buildTripPlan(input: BuildTripPlanInput): TripPlan {
  const { suggestion, origin, destination, labels } = input;

  const originEndpoint: TripEndpoint = {
    coordinate: origin,
    kind: 'userLocation',
    label: labels.origin,
  };
  const destinationEndpoint: TripEndpoint = {
    coordinate: destination,
    kind: 'destination',
    label: labels.destination,
  };

  const legs: TripLeg[] = [];
  const push = (build: (index: number) => TripLeg) => {
    legs.push(build(legs.length));
  };

  const busLegs = suggestion.legs;
  const lastBusIndex = busLegs.length - 1;

  // 1) Caminata inicial: solo si el usuario NO está prácticamente sobre la parada de abordaje
  //    (mismo criterio que `isUserAtStop`, con el radio de "misma calle").
  const firstBoardStop = busLegs[0]?.originStop;
  if (firstBoardStop) {
    const originWalkMeters = haversineDistanceMeters(origin, stopCoordinate(firstBoardStop));
    if (originWalkMeters > SAME_STREET_RADIUS_METERS) {
      push((index) => ({
        id: `${index}:originWalk`,
        index,
        order: index + 1,
        kind: 'walk',
        role: 'originWalk',
        from: originEndpoint,
        to: stopEndpoint(firstBoardStop),
        distanceMeters: originWalkMeters,
        durationSeconds: walkSeconds(originWalkMeters),
      } satisfies WalkLeg));
    }
  }

  busLegs.forEach((leg, busIndex) => {
    // 2) Caminata de trasbordo: la trae el propio planificador cuando las dos rutas no comparten
    //    parada. Si el trasbordo es en la misma parada no hay caminata y no se crea tramo.
    const transferWalk = leg.transferWalkFromPreviousLeg;
    if (busIndex > 0 && transferWalk && transferWalk.distanceMeters > 0) {
      push((index) => ({
        id: `${index}:transferWalk`,
        index,
        order: index + 1,
        kind: 'walk',
        role: 'transferWalk',
        from: stopEndpoint(transferWalk.fromStop),
        to: stopEndpoint(transferWalk.toStop),
        distanceMeters: transferWalk.distanceMeters,
        durationSeconds: transferWalk.durationSeconds,
      } satisfies WalkLeg));
    }

    const isLastBusLeg = busIndex === lastBusIndex;
    // La bajada del último bus puede caer sobre el trazado sin parada formal (`alightPoint`).
    const alightPoint = isLastBusLeg ? suggestion.alightPoint ?? null : null;
    const alightEndpoint: TripEndpoint = alightPoint
      ? {
          coordinate: { latitude: alightPoint.latitude, longitude: alightPoint.longitude },
          kind: 'alightPoint',
          label: labels.alightPoint,
          stopId: leg.destinationStop.id,
        }
      : stopEndpoint(leg.destinationStop);

    push((index) => ({
      id: `${index}:bus`,
      index,
      order: index + 1,
      kind: 'bus',
      role: 'bus',
      from: stopEndpoint(leg.originStop),
      to: alightEndpoint,
      distanceMeters: leg.approxDistanceMeters,
      durationSeconds: leg.approxDurationSeconds,
      route: leg.route,
      routeStops: leg.routeStops,
      boardStop: leg.originStop,
      alightStop: leg.destinationStop,
      alightPoint: alightPoint
        ? { latitude: alightPoint.latitude, longitude: alightPoint.longitude }
        : null,
      stopCount: countStops(leg.routeStops, leg.originStop.id, leg.destinationStop.id),
      busIndex,
      isLastBusLeg,
    } satisfies BusLeg));
  });

  // 3) Caminata final: desde donde realmente deja el bus (punto sobre el trazado si lo hay, si no
  //    la parada de bajada) hasta el destino, solo si la parada no está ya junto al destino.
  const lastLeg = legs[legs.length - 1];
  if (lastLeg && lastLeg.kind === 'bus') {
    const finalWalkMeters = suggestion.alightPoint
      ? haversineDistanceMeters(lastLeg.to.coordinate, destination)
      : suggestion.destinationStopDistanceMeters;
    if (finalWalkMeters > DESTINATION_RADIUS_METERS) {
      push((index) => ({
        id: `${index}:finalWalk`,
        index,
        order: index + 1,
        kind: 'walk',
        role: 'finalWalk',
        from: lastLeg.to,
        to: destinationEndpoint,
        distanceMeters: finalWalkMeters,
        durationSeconds: walkSeconds(finalWalkMeters),
      } satisfies WalkLeg));
    }
  }

  const walkLegs = legs.filter((leg) => leg.kind === 'walk');

  return {
    id: buildTripPlanId(suggestion, destination),
    legs,
    totalWalkMeters: walkLegs.reduce((acc, leg) => acc + leg.distanceMeters, 0),
    totalWalkSeconds: walkLegs.reduce((acc, leg) => acc + leg.durationSeconds, 0),
    totalDurationSeconds: legs.reduce((acc, leg) => acc + leg.durationSeconds, 0),
    busLegCount: busLegs.length,
    transferCount: Math.max(0, busLegs.length - 1),
    origin: originEndpoint,
    destination: destinationEndpoint,
    suggestion,
  };
}

/** Paradas del tramo, abordaje y bajada incluidas. Devuelve 0 si el recorrido no las contiene. */
function countStops(
  routeStops: { stopId: string }[],
  boardStopId: string,
  alightStopId: string
): number {
  const boardIndex = routeStops.findIndex((item) => item.stopId === boardStopId);
  const alightIndex = routeStops.findIndex((item) => item.stopId === alightStopId);
  if (boardIndex < 0 || alightIndex < 0) {
    return 0;
  }
  return Math.abs(alightIndex - boardIndex) + 1;
}

/**
 * Clave estable del viaje: cambia cuando cambia el destino o cualquier tramo (ruta, abordaje o
 * bajada). Dispara el redibujado animado y resetea la selección de tramo.
 */
function buildTripPlanId(suggestion: DestinationRouteSuggestion, destination: MapCoordinate): string {
  const legsKey = suggestion.legs
    .map((leg) => `${leg.route.id}>${leg.originStop.id}>${leg.destinationStop.id}`)
    .join('|');
  return `${destination.latitude.toFixed(5)},${destination.longitude.toFixed(5)}#${legsKey}`;
}
