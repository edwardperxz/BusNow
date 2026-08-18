import { getFirestore, Timestamp, WriteBatch } from "firebase-admin/firestore";
import { ETAResult } from "../../types/eta";

const CACHE_TTL_SECONDS = 30;
// Las direcciones entre dos textos (origen/destino) son estables: se cachean 24h para
// evitar repetir 2 geocodificaciones Nominatim + 1 OSRM por cada llamada idéntica.
const DIRECTIONS_CACHE_TTL_SECONDS = 24 * 60 * 60;

interface CachedETA {
  result: ETAResult;
  cachedAt: Timestamp;
  expiresAt: Timestamp;
}

interface CachedDirections<T> {
  result: T;
  cachedAt: Timestamp;
  expiresAt: Timestamp;
}

function buildDirectionsKey(origin: string, destination: string): string {
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  // Los IDs de documento de Firestore no pueden contener '/'; se sustituyen.
  return `${normalize(origin)}__${normalize(destination)}`.replace(/[/\\]/g, "-").slice(0, 400);
}

export async function getDirectionsFromCache<T>(origin: string, destination: string): Promise<T | null> {
  const db = getFirestore();
  const ref = db.collection("directions_cache").doc(buildDirectionsKey(origin, destination));

  const snap = await ref.get();
  if (!snap.exists) return null;

  const data = snap.data() as CachedDirections<T>;
  if (data.expiresAt.toMillis() < Timestamp.now().toMillis()) {
    ref.delete().catch(() => {});
    return null;
  }

  return data.result;
}

export async function saveDirectionsToCache<T>(origin: string, destination: string, result: T): Promise<void> {
  const db = getFirestore();
  const now = Timestamp.now();
  const expiresAt = Timestamp.fromMillis(now.toMillis() + DIRECTIONS_CACHE_TTL_SECONDS * 1000);

  await db.collection("directions_cache").doc(buildDirectionsKey(origin, destination)).set({
    result,
    cachedAt: now,
    expiresAt,
  } satisfies CachedDirections<T>);
}

/**
 * Identidad de un cálculo de ETA a efectos de caché.
 *
 * Cuando hay ruta se cachea por posición A LO LARGO del trazado, no por lat/lng: un bus en
 * movimiento cambia de coordenadas en cada refresco, así que una clave geográfica fina (la anterior
 * redondeaba a ~11 m) nunca acertaba. Con cubos de 100 m sobre el trazado, varios pasajeros mirando
 * la misma ruta comparten resultado y solo se paga una llamada al proveedor.
 */
export interface ETACacheKey {
  routeId?: string;
  busAlongMeters?: number;
  stopAlongMeters?: number;
  busLat: number;
  busLng: number;
  stopLat: number;
  stopLng: number;
}

/** Tamaño del cubo a lo largo del trazado. A velocidad urbana ≈ 15 s de recorrido. */
const ALONG_BUCKET_METERS = 100;

function buildCacheKey(key: ETACacheKey): string {
  if (key.routeId && Number.isFinite(key.busAlongMeters) && Number.isFinite(key.stopAlongMeters)) {
    const bucket = (meters: number) => Math.round(meters / ALONG_BUCKET_METERS);
    const safeRouteId = key.routeId.replace(/[/\\]/g, "-").slice(0, 200);
    return `r_${safeRouteId}_${bucket(key.busAlongMeters as number)}_${bucket(key.stopAlongMeters as number)}`;
  }

  // Sin ruta no hay eje sobre el que agrupar: se vuelve a la clave geográfica (~11 m).
  const round = (n: number) => Math.round(n * 10000) / 10000;
  return `${round(key.busLat)}_${round(key.busLng)}_${round(key.stopLat)}_${round(key.stopLng)}`;
}

export async function getETAFromCache(key: ETACacheKey): Promise<ETAResult | null> {
  const db = getFirestore();
  const ref = db.collection("eta_cache").doc(buildCacheKey(key));

  const snap = await ref.get();
  if (!snap.exists) return null;

  const data = snap.data() as CachedETA;
  const now = Timestamp.now();

  if (data.expiresAt.toMillis() < now.toMillis()) {
    // Expirado — borrar en background sin bloquear
    ref.delete().catch(() => {});
    return null;
  }

  return data.result;
}

export async function saveETAToCache(key: ETACacheKey, result: ETAResult): Promise<void> {
  const db = getFirestore();
  const now = Timestamp.now();
  const expiresAt = Timestamp.fromMillis(now.toMillis() + CACHE_TTL_SECONDS * 1000);

  await db.collection("eta_cache").doc(buildCacheKey(key)).set({
    result,
    cachedAt: now,
    expiresAt,
  } satisfies CachedETA);
}

/**
 * Contador diario de llamadas al proveedor de tráfico de pago.
 *
 * Se consulta ANTES de llamar (para degradar a OSRM si el tope está alcanzado) y se incrementa
 * después. El incremento es `best effort`: si falla no se bloquea la respuesta al pasajero, solo se
 * pierde precisión en el contador.
 */
function providerUsageDocId(dayKey: string, provider: string): string {
  return `${dayKey}_${provider}`;
}

/** Clave de día en UTC (`yyyy-mm-dd`) a partir de un instante. */
export function usageDayKey(atMs: number): string {
  return new Date(atMs).toISOString().slice(0, 10);
}

export async function getProviderUsage(dayKey: string, provider: string): Promise<number> {
  const db = getFirestore();
  const snap = await db.collection("provider_usage").doc(providerUsageDocId(dayKey, provider)).get();
  if (!snap.exists) return 0;
  const count = Number(snap.data()?.count ?? 0);
  return Number.isFinite(count) ? count : 0;
}

export async function incrementProviderUsage(dayKey: string, provider: string): Promise<void> {
  const db = getFirestore();
  const ref = db.collection("provider_usage").doc(providerUsageDocId(dayKey, provider));

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists ? Number(snap.data()?.count ?? 0) : 0;
    tx.set(
      ref,
      {
        count: (Number.isFinite(current) ? current : 0) + 1,
        dayKey,
        provider,
        updatedAt: Timestamp.now(),
      },
      { merge: true }
    );
  });
}

async function purgeExpiredCollection(collection: string): Promise<number> {
  const db = getFirestore();
  const now = Timestamp.now();

  const snap = await db
    .collection(collection)
    .where("expiresAt", "<", now)
    .limit(400) // límite por lote de escritura de Firestore
    .get();

  if (snap.empty) return 0;

  // Firestore batch admite hasta 500 operaciones
  const batch: WriteBatch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();

  return snap.size;
}

/**
 * Elimina todas las entradas de eta_cache cuyo expiresAt < now.
 * Llamar desde una Cloud Function scheduled (ej. cada 5 minutos).
 */
export async function purgeExpiredETACache(): Promise<number> {
  return purgeExpiredCollection("eta_cache");
}

/** Elimina las entradas expiradas de directions_cache. */
export async function purgeExpiredDirectionsCache(): Promise<number> {
  return purgeExpiredCollection("directions_cache");
}
