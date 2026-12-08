import { CallableClientError } from './callableError';
import { translate } from './i18n';

/** Código con el que se marcan los fallos por sesión no autenticada (para reaccionar en la UI). */
export const DRIVER_UNAUTHENTICATED_CODE = 'functions/unauthenticated';

/** True si el error proviene de una sesión no autenticada (token ausente/expirado). */
export function isUnauthenticatedError(error: unknown): boolean {
  const code = (error as { code?: unknown })?.code;
  return code === DRIVER_UNAUTHENTICATED_CODE || code === 'unauthenticated';
}

/** Forma mínima de Auth que necesita `ensureDriverAuthReady` (facilita las pruebas). */
export interface DriverAuthLike {
  currentUser: { getIdToken: (forceRefresh?: boolean) => Promise<string> } | null;
  authStateReady?: () => Promise<void>;
}

/**
 * Garantiza que hay una sesión de Firebase lista antes de enviar la ubicación.
 *
 * 1. Si `currentUser` es null, puede ser un parpadeo mientras la persistencia de React Native
 *    restaura la sesión: se espera `authStateReady()` y se reconfirma antes de rendirse. Así el
 *    servicio del conductor no se apaga solo por un null momentáneo.
 * 2. Con sesión presente, pre-calienta el token de ID para que la SDK de Functions lo adjunte a
 *    la callable (evita `functions/unauthenticated` cuando el token aún no estaba materializado).
 *
 * Lanza `CallableClientError` con `DRIVER_UNAUTHENTICATED_CODE` solo si NO hay sesión real.
 */
export async function ensureDriverAuthReady(authLike: DriverAuthLike): Promise<void> {
  if (!authLike.currentUser) {
    if (typeof authLike.authStateReady === 'function') {
      try {
        await authLike.authStateReady();
      } catch {
        // Ignorar: se reconfirma con currentUser abajo.
      }
    }

    if (!authLike.currentUser) {
      throw new CallableClientError({
        code: DRIVER_UNAUTHENTICATED_CODE,
        message: translate('system.signInToShare'),
      });
    }
  }

  try {
    await authLike.currentUser.getIdToken();
  } catch {
    // Si falla, la política de reintentos refrescará el token con getIdToken(true).
  }
}
