/** Supabase devuelve como máximo esta cantidad de filas por petición. */
export const SUPABASE_PAGE_SIZE = 1000;

type PageResponse<T, E> = { data: T[] | null; error: E | null };

/**
 * Lee una consulta completa por páginas. Sin esto Supabase corta en 1000 filas sin avisar y a las
 * rutas les faltan paradas. La consulta debe tener un orden total (desempate por una clave única)
 * para que ninguna fila se repita ni se pierda entre páginas.
 */
export async function fetchAllRows<T, E>(
  page: (from: number, to: number) => PromiseLike<PageResponse<T, E>>,
): Promise<PageResponse<T, E>> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + SUPABASE_PAGE_SIZE - 1);
    // Con una lista a medias es peor que sin lista: se devuelve solo el error.
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < SUPABASE_PAGE_SIZE) return { data: rows, error: null };
  }
}
