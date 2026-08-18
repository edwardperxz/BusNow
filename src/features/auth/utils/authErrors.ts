/**
 * Traduce errores de Firebase Auth a mensajes claros y amigables en español.
 *
 * Firebase entrega mensajes crudos como "Firebase: Error (auth/invalid-credential)."
 * que no deben mostrarse al usuario. Aquí mapeamos el código a una clave i18n.
 * Si el error ya trae un mensaje propio en español (lanzado por nosotros), se respeta.
 */

/** Código Firebase → clave de traducción (auth.errors.*) */
const CODE_TO_KEY: Record<string, string> = {
  'auth/invalid-email': 'auth.errors.invalidEmail',
  'auth/user-disabled': 'auth.errors.userDisabled',
  'auth/user-not-found': 'auth.errors.invalidCredentials',
  'auth/wrong-password': 'auth.errors.invalidCredentials',
  'auth/invalid-credential': 'auth.errors.invalidCredentials',
  'auth/invalid-login-credentials': 'auth.errors.invalidCredentials',
  'auth/email-already-in-use': 'auth.errors.emailInUse',
  'auth/weak-password': 'auth.errors.weakPassword',
  'auth/missing-password': 'auth.errors.missingPassword',
  'auth/too-many-requests': 'auth.errors.tooManyRequests',
  'auth/network-request-failed': 'auth.errors.network',
  'auth/operation-not-allowed': 'auth.errors.operationNotAllowed',
};

/** Extrae el código `auth/...` del objeto de error o de su mensaje. */
function extractCode(error: unknown): string | null {
  const withCode = error as { code?: string; message?: string } | null;
  if (withCode?.code && typeof withCode.code === 'string') {
    return withCode.code;
  }
  const match = withCode?.message?.match(/auth\/[a-z-]+/);
  return match ? match[0] : null;
}

/**
 * Devuelve un mensaje de error listo para mostrar, en español.
 * @param error error capturado
 * @param t función de traducción de useSettings()
 */
export function getAuthErrorMessage(error: unknown, t: (key: string) => string): string {
  const code = extractCode(error);
  if (code && CODE_TO_KEY[code]) {
    return t(CODE_TO_KEY[code]);
  }

  // Mensajes propios (lanzados por AuthContext) ya vienen en español; los respetamos
  // siempre que no sean el formato crudo de Firebase.
  const message = (error as { message?: string } | null)?.message;
  if (message && !/^Firebase:/i.test(message) && !message.includes('auth/')) {
    return message;
  }

  return t('auth.errors.generic');
}
