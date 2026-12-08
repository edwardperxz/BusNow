// Historial de búsquedas del usuario, guardado SOLO en el dispositivo. La tabla `search_logs` de
// Supabase es analítica anónima: con la clave pública no se puede leer ni borrar.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_PREFIX = '@BusNow:search_history:';
/** Clave de los "lugares recientes" del buscador del mapa: también es historial. */
export const RECENT_PLACES_KEY = '@BusNow:recent_places';
const MAX_ENTRIES = 50;

export interface SearchLogEntry {
  id: string;
  mode: 'destination_mode' | 'routes_mode';
  originLat: number | null;
  originLng: number | null;
  destinationLat: number | null;
  destinationLng: number | null;
  destinationLabel: string | null;
  selectedRouteId: string | null;
  routeName: string | null;
  routeOrigin: string | null;
  routeDestination: string | null;
  createdAt: string;
}

/** `userId` es el uid de Firebase; null = invitado. Cada uno tiene su propio historial. */
function keyFor(userId: string | null) {
  return `${KEY_PREFIX}${userId ?? 'guest'}`;
}

// Las escrituras van en cola: dos búsquedas seguidas no deben pisarse al leer-modificar-escribir.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => undefined);
  return result;
}

export async function getSearchHistory(userId: string | null): Promise<SearchLogEntry[]> {
  const raw = await AsyncStorage.getItem(keyFor(userId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SearchLogEntry[]) : [];
  } catch {
    return [];
  }
}

/** Best-effort: guardar el historial nunca debe romper una búsqueda. */
export function addSearchHistoryEntry(
  userId: string | null,
  entry: Omit<SearchLogEntry, 'id' | 'createdAt'>
): Promise<void> {
  return enqueue(async () => {
    const entries = await getSearchHistory(userId);
    const next: SearchLogEntry = {
      ...entry,
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify([next, ...entries].slice(0, MAX_ENTRIES)));
  }).catch(() => undefined);
}

export function removeSearchHistoryEntry(userId: string | null, id: string): Promise<void> {
  return enqueue(async () => {
    const entries = await getSearchHistory(userId);
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify(entries.filter((entry) => entry.id !== id)));
  });
}

/**
 * Borra todo el historial local de un usuario (null = invitado), incluidos los lugares recientes
 * del buscador. Usarla también al eliminar una cuenta.
 */
export function clearLocalSearchHistory(userId: string | null): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.removeItem(keyFor(userId));
    await AsyncStorage.removeItem(RECENT_PLACES_KEY);
  });
}
