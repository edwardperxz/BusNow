import type { MapCoordinate } from '../types';
import { isBusLeg, type TripPlan } from './types';

type LegCoordinates = (legId: string) => MapCoordinate[];

/**
 * Qué encuadrar para "¿dónde me subo?": la caminata hasta el primer bus, la parada de abordaje y el
 * pasajero (solo si hay GPS). No incluye al bus: su posición no se enseña en el mapa.
 */
export function boardingFocus(
  plan: TripPlan,
  coordinatesOf: LegCoordinates,
  userLocation: MapCoordinate | null
): MapCoordinate[] {
  const firstBusIndex = plan.legs.findIndex(isBusLeg);
  if (firstBusIndex < 0) {
    return [];
  }
  return [
    ...plan.legs.slice(0, firstBusIndex).flatMap((leg) => coordinatesOf(leg.id)),
    plan.legs[firstBusIndex].from.coordinate,
    ...(userLocation ? [userLocation] : []),
  ];
}

/** Qué encuadrar para "¿dónde me bajo?": el punto de bajada y la caminata hasta el destino. */
export function alightFocus(plan: TripPlan, coordinatesOf: LegCoordinates): MapCoordinate[] {
  const lastBusIndex = plan.legs.map(isBusLeg).lastIndexOf(true);
  if (lastBusIndex < 0) {
    return [];
  }
  const finalLegs = plan.legs.slice(lastBusIndex + 1);
  return [
    plan.legs[lastBusIndex].to.coordinate,
    ...finalLegs.flatMap((leg) => [...coordinatesOf(leg.id), leg.to.coordinate]),
  ];
}
