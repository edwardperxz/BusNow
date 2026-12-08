/** Minutos de antelación del aviso "tu bus está cerca". */
export const ARRIVAL_ALERT_MINUTES = 3;
const THRESHOLD_MS = ARRIVAL_ALERT_MINUTES * 60_000;
/** Pasado este margen desde la llegada prevista, avisar ya no sirve (la app volvió tarde). */
const LATE_GRACE_MS = 30_000;

export type ArrivalAlertDecision =
  | { action: 'fire' }
  | { action: 'wait'; delayMs: number }
  | { action: 'skip' };

/** Qué hacer con un aviso activo según el último ETA (duración medida en `anchorMs`). */
export function decideArrivalAlert(
  eta: { durationSeconds: number; anchorMs: number },
  nowMs: number
): ArrivalAlertDecision {
  const remainingMs = eta.anchorMs + eta.durationSeconds * 1000 - nowMs;
  if (!Number.isFinite(remainingMs) || remainingMs < -LATE_GRACE_MS) {
    return { action: 'skip' };
  }
  if (remainingMs <= THRESHOLD_MS) {
    return { action: 'fire' };
  }
  return { action: 'wait', delayMs: remainingMs - THRESHOLD_MS };
}

/** Identifica "el bus de esta ruta llegando a este punto", sin importar qué vehículo sea. */
export function arrivalAlertKey(
  routeId: string | null | undefined,
  stop: { latitude: number; longitude: number } | null | undefined
): string | null {
  return routeId && stop ? `${routeId}|${stop.latitude.toFixed(5)}|${stop.longitude.toFixed(5)}` : null;
}
