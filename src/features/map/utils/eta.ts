// Utilidades de presentación del tiempo de llegada, pensadas para el usuario final
// (sin tecnicismos ni códigos internos).

type Language = 'es' | 'en';

/**
 * Segundos que faltan según el último cálculo del backend.
 *
 * `durationSeconds` se midió en el instante `anchorMs`, así que hay que descontar lo transcurrido
 * desde entonces. Sumar la duración a `now` (el error anterior) empujaba la llegada hacia el futuro
 * un segundo por cada segundo que pasaba: el ETA nunca bajaba.
 */
export function remainingSeconds(durationSeconds: number, anchorMs: number, nowMs: number): number {
  const elapsed = Math.max(0, Math.floor((nowMs - anchorMs) / 1000));
  return Math.max(0, Math.round(durationSeconds) - elapsed);
}

/**
 * Minutos que se muestran en grande. Por debajo de un minuto no se dice "0 min": el bus está
 * llegando y esa es la información útil, así que se devuelve `null` y la UI muestra ese estado.
 */
export function formatEtaMinutes(seconds: number): number | null {
  if (seconds <= 45) {
    return null;
  }
  return Math.max(1, Math.round(seconds / 60));
}

/**
 * Formatea la hora estimada de llegada en formato 12h localizado:
 *   es → "3:45 p.m."   ·   en → "3:45 PM"
 *
 * `anchorMs` es el instante en que el backend midió la duración, NO "ahora": una hora de llegada
 * es un punto fijo en el reloj y no debe desplazarse sola entre recálculos.
 */
export function formatArrivalTime(durationSeconds: number, anchorMs: number, language: Language = 'es'): string {
  const arrival = new Date(anchorMs + durationSeconds * 1000);
  const hours24 = arrival.getHours();
  const minutes = String(arrival.getMinutes()).padStart(2, '0');
  const isPm = hours24 >= 12;
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;

  if (language === 'en') {
    return `${hours12}:${minutes} ${isPm ? 'PM' : 'AM'}`;
  }

  return `${hours12}:${minutes} ${isPm ? 'p.m.' : 'a.m.'}`;
}

// Convierte un error crudo del cálculo de tiempo (que puede traer códigos internos como
// `functions/unauthenticated`) en un mensaje amable para el usuario. `translate` es el accesor
// `t` de i18n; se usa para no acoplar este util a un idioma concreto.
export function getFriendlyEtaError(rawError: string | null | undefined, translate: (key: string) => string): string {
  if (!rawError) {
    return translate('map.arrivalErrorGeneric');
  }

  const lower = rawError.toLowerCase();

  // Límite de uso de prueba alcanzado: se muestra con su hint de registro.
  if (lower.includes('usos') || lower.includes('límite') || lower.includes('limit') || lower.includes('trial')) {
    return rawError;
  }

  // Cualquier otro error (incluidos códigos técnicos) se resume en un mensaje neutro y amable.
  return translate('map.arrivalErrorGeneric');
}
