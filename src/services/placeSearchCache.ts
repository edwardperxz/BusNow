import { supabase } from '../utils/supabase';
import { RUNTIME_CONFIG } from '../config/runtimeConfig';

export interface CachedPlaceRow {
  place_id_external: string;
  display_name: string;
  lat: number;
  lng: number;
  type: string | null;
  provider: string;
}

export function normalizeQuery(query: string): string {
  return query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export async function getCachedPlaces(queryNormalized: string): Promise<CachedPlaceRow[] | null> {
  const client = supabase;
  if (!client || !queryNormalized) {
    return null;
  }

  try {
    const staleBefore = new Date(
      Date.now() - RUNTIME_CONFIG.places.cacheTtlDays * 24 * 60 * 60 * 1000
    ).toISOString();

    // El caché es una optimización, no un bloqueante: si Supabase tarda, se aborta y la búsqueda
    // sigue con los proveedores en vez de quedarse estancada esperando la lectura.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RUNTIME_CONFIG.places.cacheReadTimeoutMs);

    let data: CachedPlaceRow[] | null = null;
    let error: unknown = null;
    try {
      const response = await client
        .from('place_search_cache')
        .select('place_id_external, display_name, lat, lng, type, provider')
        .eq('query_normalized', queryNormalized)
        .gte('last_used_at', staleBefore)
        .abortSignal(controller.signal);
      data = response.data as CachedPlaceRow[] | null;
      error = response.error;
    } finally {
      clearTimeout(timer);
    }

    if (error || !data || data.length === 0) {
      return null;
    }

    // Best-effort: refresca hit_count/last_used_at sin bloquear la respuesta al usuario.
    void client
      .from('place_search_cache')
      .update({ last_used_at: new Date().toISOString() })
      .eq('query_normalized', queryNormalized)
      .then(() => undefined, () => undefined);

    return data as CachedPlaceRow[];
  } catch {
    return null;
  }
}

export async function setCachedPlaces(
  queryNormalized: string,
  queryRaw: string,
  provider: 'geoapify' | 'nominatim',
  results: CachedPlaceRow[]
): Promise<void> {
  const client = supabase;
  if (!client || !queryNormalized || results.length === 0) {
    return;
  }

  try {
    const rows = results.map((result) => ({
      query_raw: queryRaw,
      query_normalized: queryNormalized,
      provider,
      display_name: result.display_name,
      place_id_external: result.place_id_external,
      lat: result.lat,
      lng: result.lng,
      type: result.type,
      hit_count: 1,
      last_used_at: new Date().toISOString(),
    }));

    await client
      .from('place_search_cache')
      // DO NOTHING ante duplicados: la clave pública no puede reescribir coordenadas ya guardadas.
      .upsert(rows, { onConflict: 'provider,query_normalized,place_id_external', ignoreDuplicates: true });
  } catch {
    // El cache es best-effort: nunca debe afectar la búsqueda.
  }
}
