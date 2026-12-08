import { getNextDepartureIndex, parseDirection, type RouteSchedule } from '../../routes/utils/schedules';

// Lo que la tarjeta de viaje puede decir aunque ningún bus esté transmitiendo: cuándo sale el
// próximo según el horario publicado y cuánto cuesta el pasaje.

export interface RouteFare {
  fromSeq: number;
  toSeq: number;
  general: number;
}

const normalize = (value: string) =>
  // Tras NFD las tildes son marcas aparte, que caen con el resto de lo no alfanumérico.
  value.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Horario del sentido de ESTA ruta. Una ruta puede traer guardados los dos sentidos, así que se
 * compara "David to Boquete" con el nombre "David - Boquete"; sin coincidencia no se muestra nada.
 */
export function pickSchedule(schedules: RouteSchedule[], routeName: string): RouteSchedule | null {
  const ends = routeName.split(/\s+(?:-|–|→)\s+/);
  if (ends.length < 2) return null;
  const from = normalize(ends[0]);
  const to = normalize(ends[ends.length - 1]);
  return (
    schedules.find((schedule) => {
      const parsed = parseDirection(schedule.direction);
      return parsed !== null && normalize(parsed.from) === from && normalize(parsed.to) === to;
    }) ?? null
  );
}

/** Próxima salida de hoy desde el origen; si ya no quedan, la primera del día siguiente. */
export function nextDeparture(
  schedule: RouteSchedule,
  now: Date
): { from: string; time: string; today: boolean } | null {
  const from = parseDirection(schedule.direction)?.from;
  if (!from || schedule.departureTimes.length === 0) return null;
  const index = getNextDepartureIndex(schedule.departureTimes, now);
  return { from, time: schedule.departureTimes[Math.max(0, index)], today: index >= 0 };
}

/**
 * Pasaje entre dos paradas: la tarifa más corta que cubre el tramo. `upTo` avisa de que solo cubre
 * el tramo la tarifa de punta a punta habiendo tarifas parciales, así que puede costar menos.
 * Sin paradas (ruta explorada) se devuelve la de punta a punta.
 */
export function pickFare(
  fares: RouteFare[],
  boardSeq?: number | null,
  alightSeq?: number | null
): { price: number; upTo: boolean } | null {
  if (fares.length === 0) return null;
  const span = (fare: RouteFare) => fare.toSeq - fare.fromSeq;
  const widest = fares.reduce((best, fare) => (span(fare) > span(best) ? fare : best));

  if (boardSeq == null || alightSeq == null) {
    return { price: widest.general, upTo: false };
  }

  const covering = fares
    .filter((fare) => fare.fromSeq <= boardSeq && fare.toSeq >= alightSeq)
    .sort((a, b) => span(a) - span(b) || a.general - b.general)[0];
  if (!covering) return null;

  const partialTrip = boardSeq !== covering.fromSeq || alightSeq !== covering.toSeq;
  return { price: covering.general, upTo: fares.length > 1 && span(covering) === span(widest) && partialTrip };
}
