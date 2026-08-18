// Nivel de tráfico para colorear el ETA, estilo Google Maps.
// El backend aplica un factor de tráfico a la duración de OSRM y devuelve tanto la duración
// ajustada (`durationSeconds`) como la de flujo libre (`freeFlowDurationSeconds`) y el
// `trafficFactor`. Aquí se deriva el nivel a partir de esos datos, con degradación limpia cuando
// no están disponibles (backend sin desplegar o cache antigua).

export type TrafficLevel = 'low' | 'moderate' | 'heavy';

// Colores exactos de Google Maps para condiciones de tráfico.
export const TRAFFIC_COLORS: Record<TrafficLevel, string> = {
  low: '#34A853', // fluido
  moderate: '#FBBC04', // moderado
  heavy: '#EA4335', // denso
};

// Umbrales de ratio (duración con tráfico / flujo libre). Coinciden con los factores del backend
// (1.0 fluido, 1.1 moderado, 1.3 denso).
const MODERATE_THRESHOLD = 1.1;
const HEAVY_THRESHOLD = 1.3;

interface TrafficInput {
  trafficFactor?: number | null;
  durationSeconds?: number | null;
  freeFlowDurationSeconds?: number | null;
}

/**
 * Determina el nivel de tráfico. Devuelve `null` cuando no hay datos suficientes (el ETA se
 * muestra entonces en color neutro del tema, sin señal de tráfico).
 */
export function getTrafficLevel({ trafficFactor, durationSeconds, freeFlowDurationSeconds }: TrafficInput): TrafficLevel | null {
  let ratio: number | null = null;

  if (typeof trafficFactor === 'number' && Number.isFinite(trafficFactor) && trafficFactor > 0) {
    ratio = trafficFactor;
  } else if (
    typeof durationSeconds === 'number' &&
    typeof freeFlowDurationSeconds === 'number' &&
    Number.isFinite(durationSeconds) &&
    Number.isFinite(freeFlowDurationSeconds) &&
    freeFlowDurationSeconds > 0
  ) {
    ratio = durationSeconds / freeFlowDurationSeconds;
  }

  if (ratio === null) {
    return null;
  }

  if (ratio >= HEAVY_THRESHOLD) {
    return 'heavy';
  }
  if (ratio >= MODERATE_THRESHOLD) {
    return 'moderate';
  }
  return 'low';
}

/**
 * Color del ETA según el nivel de tráfico, o `fallback` (color del tema) cuando no hay señal.
 */
export function getTrafficColor(level: TrafficLevel | null, fallback: string): string {
  return level ? TRAFFIC_COLORS[level] : fallback;
}
