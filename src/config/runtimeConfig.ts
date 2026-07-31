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
  },
  callable: {
    timeoutMs: 12000,
    maxRetries: 1,
    retryBaseDelayMs: 600,
  },
} as const;
