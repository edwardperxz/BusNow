import { auth } from './firebaseApp';
import { RUNTIME_CONFIG } from '../config/runtimeConfig';
import { CallableClientError, type CallableErrorLike } from './callableError';

// Se re-exportan para no romper los imports existentes (`from './callableClient'`).
export { CallableClientError };
export type { CallableErrorLike };

type CallableFn<TRequest> = (payload: TRequest) => Promise<{ data: unknown }>;

type Policy = {
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
};

function getErrorCode(error: unknown): string {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' ? code : '';
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'string') {
    return error.trim().length > 0 ? error : fallback;
  }

  if (error instanceof Error) {
    return error.message?.trim().length ? error.message : fallback;
  }

  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' && message.trim().length > 0 ? message : fallback;
}

function getErrorDetails(error: unknown): unknown {
  return (error as { details?: unknown })?.details;
}

function toClientError(error: unknown, fallback: string): CallableClientError {
  return new CallableClientError({
    code: getErrorCode(error),
    message: getErrorMessage(error, fallback),
    details: getErrorDetails(error),
  });
}

async function delay(ms: number): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    const timeoutHandle = setTimeout(() => {
      reject(new CallableClientError({ code: 'client/timeout', message: 'La operación tardó demasiado. Verifica tu conexión e intenta de nuevo.' }));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timeoutHandle);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timeoutHandle);
        reject(error);
      });
  });
}

function shouldRefreshAuth(error: unknown): boolean {
  const errorCode = getErrorCode(error);
  return errorCode === 'functions/unauthenticated';
}

/**
 * Solo se reintentan errores realmente transitorios. En particular NO se reintenta
 * `client/timeout`: el timeout es del cliente y no aborta la ejecución de la Cloud
 * Function, así que un reintento dispararía una segunda invocación facturable mientras
 * la primera sigue corriendo. Tampoco se reintentan errores permanentes (argumentos
 * inválidos, permisos, etc.). El caso `unauthenticated` se maneja aparte con refresh.
 */
function isRetriableError(error: unknown): boolean {
  const code = getErrorCode(error);
  if (code === 'functions/unauthenticated') {
    return true; // se reintenta una vez tras refrescar el token
  }
  return (
    code === 'functions/unavailable' ||
    code === 'functions/internal' ||
    code === 'functions/deadline-exceeded' ||
    code === 'functions/resource-exhausted'
  );
}

export async function callCallableWithPolicy<TRequest, TResponse>(
  callable: CallableFn<TRequest>,
  payload: TRequest,
  fallbackMessage: string,
  policy?: Policy
): Promise<TResponse> {
  const timeoutMs = policy?.timeoutMs ?? RUNTIME_CONFIG.callable.timeoutMs;
  const maxRetries = policy?.maxRetries ?? RUNTIME_CONFIG.callable.maxRetries;
  const retryBaseDelayMs = policy?.retryBaseDelayMs ?? RUNTIME_CONFIG.callable.retryBaseDelayMs;
  const totalAttempts = Math.max(0, maxRetries) + 1;

  let lastError: unknown;

  for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
    try {
      if (attempt > 0) {
        const backoffDelay = retryBaseDelayMs * Math.pow(2, attempt - 1);
        await delay(backoffDelay);
      }

      const response = await withTimeout(callable(payload), timeoutMs);
      return response.data as TResponse;
    } catch (error) {
      lastError = error;

      if (shouldRefreshAuth(error) && auth.currentUser) {
        try {
          await auth.currentUser.getIdToken(true);
          await delay(250);
        } catch {
          // Continue and surface the original callable error below.
        }
      }

      // No reintentar timeouts/errores permanentes: evita segundas invocaciones facturables.
      if (!isRetriableError(error)) {
        break;
      }

      if (attempt >= totalAttempts - 1) {
        break;
      }
    }
  }

  throw toClientError(lastError, fallbackMessage);
}
