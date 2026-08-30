import type { MapCoordinate } from '../types';
import type {
  DestinationRouteSuggestion,
  TransportRoute,
  TransportRouteStop,
  TransportStop,
} from '../../../services/supabaseTransport';

// Modelo ÚNICO del viaje que se dibuja en el mapa: una lista ordenada de tramos, cada uno a pie o
// en bus, tal y como los presenta Google Maps. Sustituye a las variables paralelas numeradas
// (bus1/bus2/bus3, caminata inicial/de trasbordo/final) que impedían identificar, seleccionar o
// colorear un tramo concreto, y quita el techo duro de 3 buses.

export type TripLegKind = 'walk' | 'bus';
export type TripLegRole = 'originWalk' | 'bus' | 'transferWalk' | 'finalWalk';
export type TripEndpointKind = 'userLocation' | 'stop' | 'alightPoint' | 'destination';

export interface TripEndpoint {
  coordinate: MapCoordinate;
  kind: TripEndpointKind;
  /** Nombre ya resuelto (parada, "Tu ubicación", lugar buscado). No queda i18n pendiente. */
  label: string;
  stopId?: string | null;
}

interface TripLegBase {
  /** Determinista (`${index}:${role}`): sobrevive a la hidratación asíncrona y al re-render. */
  id: string;
  index: number;
  /** Número 1-based que se muestra al usuario. */
  order: number;
  kind: TripLegKind;
  role: TripLegRole;
  from: TripEndpoint;
  to: TripEndpoint;
  distanceMeters: number;
  durationSeconds: number;
}

export interface WalkLeg extends TripLegBase {
  kind: 'walk';
  role: 'originWalk' | 'transferWalk' | 'finalWalk';
}

export interface BusLeg extends TripLegBase {
  kind: 'bus';
  role: 'bus';
  route: TransportRoute;
  routeStops: TransportRouteStop[];
  boardStop: TransportStop;
  alightStop: TransportStop;
  /** Bajada sobre el trazado cuando la ruta pasa junto al destino sin parada formal. */
  alightPoint?: MapCoordinate | null;
  /** Paradas del tramo (incluye abordaje y bajada). */
  stopCount: number;
  /** Posición de este bus entre los buses del viaje (0, 1, 2…). */
  busIndex: number;
  isLastBusLeg: boolean;
}

export type TripLeg = WalkLeg | BusLeg;

export interface TripPlan {
  /** Clave estable del viaje: dispara el redibujado animado y resetea la selección de tramo. */
  id: string;
  legs: TripLeg[];
  totalWalkMeters: number;
  totalWalkSeconds: number;
  totalDurationSeconds: number;
  busLegCount: number;
  transferCount: number;
  origin: TripEndpoint;
  destination: TripEndpoint;
  /** Sugerencia original: la siguen necesitando el ETA, las alternativas y `lockRoute`. */
  suggestion: DestinationRouteSuggestion;
}

export function isBusLeg(leg: TripLeg): leg is BusLeg {
  return leg.kind === 'bus';
}

export function isWalkLeg(leg: TripLeg): leg is WalkLeg {
  return leg.kind === 'walk';
}
