/**
 * Consulta la fuente principal y, si falla o no trae nada, la de respaldo.
 *
 * La diferencia con un try/catch suelto: si la principal FALLÓ y el respaldo no aporta datos, se
 * propaga el fallo. Devolver "vacío" ahí mostraba "no hay rutas" cuando en realidad no hubo
 * respuesta, sin explicación ni opción de reintentar.
 */
export async function resolveWithFallback<T>(
  primary: () => Promise<T>,
  fallback: () => Promise<T>,
  isEmpty: (value: T) => boolean
): Promise<T> {
  let primaryResult: { value: T } | null = null;
  let primaryError: unknown = null;

  try {
    const value = await primary();
    if (!isEmpty(value)) return value;
    primaryResult = { value };
  } catch (error) {
    primaryError = error;
    console.warn('[data] La fuente principal falló, usando el respaldo:', error);
  }

  try {
    const value = await fallback();
    if (primaryResult || !isEmpty(value)) return value;
  } catch (error) {
    if (primaryResult) return primaryResult.value;
    throw primaryError ?? error;
  }

  throw primaryError;
}
