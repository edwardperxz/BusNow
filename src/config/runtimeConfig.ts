type NumericConfig = {
  env: string | undefined;
  fallback: number;
  min?: number;
  max?: number;
};

function readNumber({ env, fallback, min, max }: NumericConfig): number {
  const parsed = Number(env);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  if (typeof min === 'number' && parsed < min) {
    return min;
  }

  if (typeof max === 'number' && parsed > max) {
    return max;
  }

  return parsed;
}

export const RUNTIME_CONFIG = {
  tracking: {
    updateIntervalMs: readNumber({
      env: process.env.EXPO_PUBLIC_LOCATION_UPDATE_INTERVAL,
      fallback: 10000,
      min: 5000,
      max: 30000,
    }),
    minDistanceMeters: readNumber({
      env: process.env.EXPO_PUBLIC_LOCATION_MIN_DISTANCE,
      fallback: 10,
      min: 3,
      max: 200,
    }),
    jitterMs: 900,
    backoff: {
      multiplier: 2,
      maxIntervalMs: 120000,
    },
  },
  eta: {
    staleAfterSeconds: 30,
    minRequestIntervalMs: 2500,
    // Cadencia de recálculo ADAPTATIVA. Entre recálculos la UI descuenta localmente, pero cuanto
    // más cerca está el bus más caro es equivocarse: con 20 minutos por delante un error de un
    // minuto no importa, con dos minutos por delante el pasajero pierde el bus. Se refresca poco
    // cuando falta mucho (barato) y a menudo cuando el bus está encima (crítico).
    // Umbral: > 10 min restantes.
    recalcFarMs: readNumber({
      env: process.env.EXPO_PUBLIC_ETA_RECALC_FAR_MS,
      fallback: 90000,
      min: 20000,
      max: 300000,
    }),
    // Umbral: entre 3 y 10 min restantes.
    recalcMidMs: readNumber({
      env: process.env.EXPO_PUBLIC_ETA_RECALC_MID_MS,
      fallback: 45000,
      min: 15000,
      max: 300000,
    }),
    // Umbral: menos de 3 min restantes.
    recalcNearMs: readNumber({
      env: process.env.EXPO_PUBLIC_ETA_RECALC_NEAR_MS,
      fallback: 20000,
      min: 10000,
      max: 300000,
    }),
    // Antigüedad máxima del último reporte del bus. Por encima, calcular un ETA sería mentir:
    // la UI avisa de que no hay señal del bus en lugar de mostrar un número sobre una posición vieja.
    staleBusFixMs: readNumber({
      env: process.env.EXPO_PUBLIC_ETA_STALE_BUS_FIX_MS,
      fallback: 120000,
      min: 30000,
      max: 900000,
    }),
    etaRecalcDistanceMeters: readNumber({
      env: process.env.EXPO_PUBLIC_ETA_RECALC_DISTANCE_METERS,
      fallback: 150,
      min: 20,
      max: 2000,
    }),
  },
  callable: {
    timeoutMs: 12000,
    maxRetries: 1,
    retryBaseDelayMs: 600,
  },
  places: {
    // Timeouts cortos: es un autocompletado interactivo. Geoapify y Nominatim corren EN PARALELO,
    // así que un proveedor lento no bloquea al otro; al agotar el timeout se decide rápido si el
    // lugar existe o no en los gratuitos para pasar a Google.
    geoapifyTimeoutMs: readNumber({
      env: process.env.EXPO_PUBLIC_GEOAPIFY_TIMEOUT_MS,
      fallback: 2500,
      min: 1000,
      max: 15000,
    }),
    nominatimTimeoutMs: readNumber({
      env: process.env.EXPO_PUBLIC_NOMINATIM_TIMEOUT_MS,
      fallback: 2500,
      min: 1000,
      max: 15000,
    }),
    cacheTtlDays: readNumber({
      env: process.env.EXPO_PUBLIC_PLACE_SEARCH_CACHE_TTL_DAYS,
      fallback: 30,
      min: 1,
      max: 365,
    }),
    // Timeout de la lectura del caché de lugares en Supabase. El caché corre EN PARALELO con los
    // proveedores (Geoapify/Nominatim), así que ya no bloquea la búsqueda; este timeout solo evita
    // que una lectura colgada quede en vuelo indefinidamente.
    cacheReadTimeoutMs: readNumber({
      env: process.env.EXPO_PUBLIC_PLACE_SEARCH_CACHE_READ_TIMEOUT_MS,
      fallback: 1500,
      min: 500,
      max: 8000,
    }),
  },
} as const;
