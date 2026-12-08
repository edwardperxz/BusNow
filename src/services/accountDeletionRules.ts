// Lógica pura de la eliminación de cuenta (sin Firebase ni React Native) para poder probarla.

/** Clave de traducción (bajo `profile.`) del mensaje que corresponde a un fallo. */
export function getDeletionErrorKey(error: unknown): string {
  const { code, details } = (error ?? {}) as { code?: string; details?: { reason?: string } };

  if (details?.reason === 'last-admin') return 'deleteAccountLastAdmin';
  if (details?.reason === 'recent-login-required') return 'deleteAccountRetryPassword';

  switch (code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'deleteAccountWrongPassword';
    case 'auth/too-many-requests':
      return 'deleteAccountTooManyAttempts';
    case 'auth/network-request-failed':
    case 'functions/unavailable':
      return 'deleteAccountOffline';
    case 'client/timeout':
    case 'functions/deadline-exceeded':
      return 'deleteAccountUnconfirmed';
    default:
      return 'deleteAccountError';
  }
}

/**
 * Claves de AsyncStorage ligadas a la persona, aparte del historial (`clearLocalSearchHistory`).
 * Se conservan las preferencias del dispositivo (idioma, tema, tipo de mapa) y su identificador.
 */
export function pickUserStorageKeys(keys: readonly string[], uid: string): string[] {
  return keys.filter(
    (key) =>
      key === '@auth_lastProfileUpdate' ||
      key.startsWith('driver.tracking.') ||
      key.startsWith(`@busnow:map-usage:${uid}:`)
  );
}
