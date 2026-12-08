import { translate } from './i18n';

/**
 * Error tipado para las llamadas a Cloud Functions callables.
 *
 * Vive en su propio módulo (sin importar `firebaseApp`/`react-native`) para que la lógica
 * pura que lo usa —p. ej. `ensureDriverAuthReady`— sea testeable sin arrastrar la cadena
 * nativa de Firebase/React Native.
 */
export interface CallableErrorLike {
  code?: string;
  details?: unknown;
  message?: string;
}

export class CallableClientError extends Error {
  code?: string;
  details?: unknown;

  constructor(error: CallableErrorLike) {
    super(error.message ?? translate('system.unexpected'));
    this.name = 'CallableClientError';
    this.code = error.code;
    this.details = error.details;
  }
}

/**
 * Devuelve un mensaje amigable para errores de Cloud Functions.
 * Se usa cuando no hay un fallback específico disponible.
 */
export function callableDefaultMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback;
  const e = error as { code?: string; message?: string };
  // Si ya trae un mensaje legible (no técnico), usarlo
  if (e.message && !e.message.includes('Firebase') && !e.message.includes('auth/')) {
    return e.message;
  }
  return fallback;
}
