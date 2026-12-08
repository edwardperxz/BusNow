export interface RouteSchedule {
  id: string;
  /** Texto de la BD, p. ej. "David to Boquete". */
  direction: string;
  /** Salidas "HH:MM" (24 h) desde el origen de ese sentido, ordenadas. */
  departureTimes: string[];
}

// Los horarios son hora de Panamá (UTC-5, sin horario de verano), esté donde esté el teléfono.
const PANAMA_OFFSET_MINUTES = -5 * 60;

/** Acepta el json de `departure_times` (array o string con el array) y descarta lo que no sea hora. */
export function normalizeDepartureTimes(raw: unknown): string[] {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];

  const times = new Set<string>();
  for (const item of value) {
    const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(item).trim());
    if (!match) continue;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) continue;
    times.add(`${String(hours).padStart(2, '0')}:${match[2]}`);
  }
  return [...times].sort();
}

export function parseDirection(direction: string): { from: string; to: string } | null {
  const match = /^(.+?)\s+(?:to|→|->)\s+(.+)$/i.exec(direction.trim());
  return match ? { from: match[1].trim(), to: match[2].trim() } : null;
}

/** Índice de la próxima salida de hoy, o -1 si ya no quedan. */
export function getNextDepartureIndex(times: string[], now: Date): number {
  const nowMinutes =
    (((now.getUTCHours() * 60 + now.getUTCMinutes() + PANAMA_OFFSET_MINUTES) % 1440) + 1440) % 1440;
  return times.findIndex((time) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes >= nowMinutes;
  });
}

export function formatDepartureTime(time: string, language: 'es' | 'en'): string {
  const [hours, minutes] = time.split(':').map(Number);
  const isPm = hours >= 12;
  const hours12 = hours % 12 === 0 ? 12 : hours % 12;
  const suffix = language === 'en' ? (isPm ? 'PM' : 'AM') : isPm ? 'p.m.' : 'a.m.';
  return `${hours12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}
