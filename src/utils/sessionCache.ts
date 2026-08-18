// Utilidades puras (sin dependencias de red/RN) para cachear y deduplicar trabajo asíncrono
// durante la sesión. Se extraen aquí para poder validarlas con tests unitarios en Node, sin
// arrastrar el grafo de imports pesados (firebase/react-native) de los servicios que las usan.

// TTL por defecto de las cachés de sesión (respuestas estables de geocoding/direcciones).
export const SESSION_CACHE_TTL_MS = 10 * 60 * 1000;

interface SessionCacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface SessionCache<T> {
  get(key: string): T | undefined;
  set(key: string, value: T, ttlMs?: number): void;
}

/**
 * Caché en memoria por sesión con expiración por entrada. `get` devuelve `undefined` tanto para
 * ausencia como para entradas expiradas (que además se purgan). Permite un TTL distinto por `set`,
 * útil para caché negativa (resultados vacíos con TTL más corto).
 */
export function makeSessionCache<T>(): SessionCache<T> {
  const store = new Map<string, SessionCacheEntry<T>>();
  return {
    get(key: string): T | undefined {
      const hit = store.get(key);
      if (!hit) return undefined;
      if (hit.expiresAt < Date.now()) {
        store.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key: string, value: T, ttlMs: number = SESSION_CACHE_TTL_MS) {
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
    },
  };
}

/**
 * Resuelve con el primer valor que cumpla `isMatch`. Si ninguna promesa lo cumple (todas resuelven),
 * devuelve `fallback`. Sirve para carreras "el primero útil gana" (p. ej. varios proveedores de
 * geocoding: gana el primero que traiga resultados). Las promesas NO deben rechazar: envuélvelas
 * para que resuelvan a un valor neutro en caso de error.
 */
export function firstMatch<T>(
  promises: Array<Promise<T>>,
  isMatch: (value: T) => boolean,
  fallback: T
): Promise<T> {
  if (promises.length === 0) {
    return Promise.resolve(fallback);
  }
  return new Promise((resolve) => {
    let remaining = promises.length;
    let settled = false;
    for (const promise of promises) {
      promise
        .then((value) => {
          if (!settled && isMatch(value)) {
            settled = true;
            resolve(value);
          }
        })
        .finally(() => {
          remaining -= 1;
          if (remaining === 0 && !settled) {
            settled = true;
            resolve(fallback);
          }
        });
    }
  });
}

export type SingleFlight = <T>(key: string, fn: () => Promise<T>) => Promise<T>;

/**
 * Deduplicación de peticiones en vuelo ("single-flight"): mientras una petición identificada por
 * `key` esté en curso, cualquier llamada con la misma `key` reutiliza la MISMA promesa en lugar de
 * lanzar trabajo nuevo. La entrada se libera al resolver o rechazar, para no cachear fallos.
 */
export function createSingleFlight(): SingleFlight {
  const inflight = new Map<string, Promise<unknown>>();
  return function run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = inflight.get(key);
    if (existing) {
      return existing as Promise<T>;
    }
    const promise = fn().finally(() => {
      inflight.delete(key);
    });
    inflight.set(key, promise);
    return promise;
  };
}
