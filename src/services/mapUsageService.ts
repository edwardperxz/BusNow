import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '../utils/supabase';

const STORAGE_KEY = '@busnow:map-usage';
/** Consultas de prueba (ETA/mapa) que un invitado puede hacer antes de tener que registrarse. */
export const GUEST_TRIAL_LIMIT = 20;
const DEFAULT_LIMIT = GUEST_TRIAL_LIMIT;

export interface MapUsageStatus {
  allowed: boolean;
  remaining: number;
  usageCount: number;
  limit: number;
  isGuest: boolean;
  message: string;
}

interface StoredUsageState {
  usageCount: number;
  updatedAt: number;
}

interface SupabaseUsageRecord {
  passenger_id: string | null;
  device_id: string | null;
  usage_count: number;
  last_usage_at: string;
  created_at: string;
  usage_type: string;
}

interface ConsumeMapUsageParams {
  eventType: string;
  userKey?: string | null;
  passengerId?: string | null;
  isGuest?: boolean;
  limit?: number;
}

const supabaseClient = supabase;

// Pub/sub ligero: permite a la UI (banner de usos, bloqueo del mapa) refrescarse en cuanto
// un invitado consume o se reinicia una consulta de prueba, sin necesidad de sondear.
type UsageChangeListener = () => void;
const usageChangeListeners = new Set<UsageChangeListener>();

export function subscribeUsageChange(listener: UsageChangeListener): () => void {
  usageChangeListeners.add(listener);
  return () => {
    usageChangeListeners.delete(listener);
  };
}

function emitUsageChange() {
  usageChangeListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Un listener defectuoso no debe impedir notificar al resto.
    }
  });
}

function getUsageStorageKey(identifier: string, usageType: string) {
  return `${STORAGE_KEY}:${identifier}:${usageType}`;
}

async function readStoredUsage(identifier: string, usageType: string): Promise<StoredUsageState> {
  try {
    const raw = await AsyncStorage.getItem(getUsageStorageKey(identifier, usageType));
    if (!raw) {
      return { usageCount: 0, updatedAt: Date.now() };
    }

    const parsed = JSON.parse(raw) as Partial<StoredUsageState>;
    return {
      usageCount: Number(parsed?.usageCount ?? 0),
      updatedAt: Number(parsed?.updatedAt ?? Date.now()),
    };
  } catch {
    return { usageCount: 0, updatedAt: Date.now() };
  }
}

async function writeStoredUsage(identifier: string, usageType: string, state: StoredUsageState) {
  await AsyncStorage.setItem(getUsageStorageKey(identifier, usageType), JSON.stringify(state));
}

export function mergeUsageState(local: StoredUsageState, remote: StoredUsageState): StoredUsageState {
  return remote.updatedAt >= local.updatedAt ? remote : local;
}

function buildUsageMessage(usageCount: number, limit: number) {
  const remaining = Math.max(0, limit - usageCount);
  return usageCount < limit
    ? `Prueba gratuita activa · ${remaining}/${limit} usos restantes`
    : `Has agotado los ${limit} usos de prueba del mapa. Regístrate para seguir usando ETA y rutas.`;
}

export function buildMapUsageStatus(usageCount: number, limit: number, isGuest: boolean): MapUsageStatus {
  const remaining = Math.max(0, limit - usageCount);

  return {
    allowed: usageCount < limit,
    remaining,
    usageCount,
    limit,
    isGuest,
    message: buildUsageMessage(usageCount, limit),
  };
}

// `map_usages.passenger_id` es uuid y la app solo tiene el uid de Firebase: se envía siempre null.
// La sincronización es best-effort; el contador que manda es el local.
async function syncToSupabase(identifier: string, usageCount: number, usageType: string) {
  if (!supabaseClient) {
    return;
  }

  try {
    const { data, error } = await supabaseClient
      .from('map_usages')
      .select('passenger_id, device_id, usage_count, last_usage_at, created_at, usage_type')
      .eq('device_id', identifier)
      .eq('usage_type', usageType)
      .order('last_usage_at', { ascending: false })
      .limit(1);

    if (error) {
      return;
    }

    const latestRemote = (data as SupabaseUsageRecord[] | null)?.[0];
    const remoteUsageCount = latestRemote ? Number(latestRemote.usage_count ?? 0) : 0;
    const nextUsageCount = Math.max(usageCount, remoteUsageCount);
    const nowIso = new Date().toISOString();

    // Update-or-insert por (device_id, usage_type): así el contador se mantiene en una sola
    // fila por dispositivo en lugar de crear una fila nueva por cada consumo (evita que la
    // tabla `map_usages` crezca sin límite). No depende de un índice único en la tabla.
    if (latestRemote) {
      await supabaseClient
        .from('map_usages')
        .update({
          usage_count: nextUsageCount,
          last_usage_at: nowIso,
        })
        .eq('device_id', identifier)
        .eq('usage_type', usageType);
    } else {
      await supabaseClient.from('map_usages').insert({
        passenger_id: null,
        device_id: identifier,
        usage_count: nextUsageCount,
        last_usage_at: nowIso,
        usage_type: usageType,
        created_at: nowIso,
      });
    }
  } catch {
    // El fallback local sigue funcionando si Supabase no está configurado o la tabla aún no existe.
  }
}

/**
 * Estado de uso leído SOLO del almacenamiento local (sin red). Es instantáneo,
 * por lo que sirve para decidir el arranque (splash/bloqueo del mapa) sin esperar
 * a Supabase. El estado remoto se reconcilia después con `getMapUsageStatus`.
 */
export async function getLocalMapUsageStatus(params: ConsumeMapUsageParams): Promise<MapUsageStatus> {
  const identifier = params.userKey || 'anonymous';
  const usageType = params.eventType;
  const limit = params.limit ?? DEFAULT_LIMIT;
  const isGuest = params.isGuest ?? !params.passengerId;
  const localState = await readStoredUsage(identifier, usageType);
  return buildMapUsageStatus(localState.usageCount, limit, isGuest);
}

export async function getMapUsageStatus(params: ConsumeMapUsageParams): Promise<MapUsageStatus> {
  const identifier = params.userKey || 'anonymous';
  const usageType = params.eventType;
  const limit = params.limit ?? DEFAULT_LIMIT;
  const localState = await readStoredUsage(identifier, usageType);
  const isGuest = params.isGuest ?? !params.passengerId;

  if (!supabaseClient) {
    return buildMapUsageStatus(localState.usageCount, limit, isGuest);
  }

  try {
    const { data, error } = await supabaseClient
      .from('map_usages')
      .select('usage_count, last_usage_at, created_at')
      .eq('device_id', identifier)
      .eq('usage_type', usageType)
      .order('last_usage_at', { ascending: false })
      .limit(1);

    if (!error && data && data.length > 0) {
      const remoteLatest = data[0] as { usage_count?: number; last_usage_at?: string; created_at?: string };
      const remoteState = {
        usageCount: Number(remoteLatest?.usage_count ?? 0),
        updatedAt: remoteLatest?.last_usage_at
          ? Date.parse(remoteLatest.last_usage_at)
          : remoteLatest?.created_at
            ? Date.parse(remoteLatest.created_at)
            : Date.now(),
      };
      const mergedState = mergeUsageState(localState, remoteState);
      await writeStoredUsage(identifier, usageType, mergedState);
      return buildMapUsageStatus(mergedState.usageCount, limit, isGuest);
    }
  } catch {
    // Fallback local si Supabase responde mal.
  }

  return buildMapUsageStatus(localState.usageCount, limit, isGuest);
}

export async function consumeMapUsage(params: ConsumeMapUsageParams): Promise<MapUsageStatus> {
  const identifier = params.userKey || 'anonymous';
  const usageType = params.eventType;
  const limit = params.limit ?? DEFAULT_LIMIT;
  const isGuest = params.isGuest ?? !params.passengerId;
  const stored = await readStoredUsage(identifier, usageType);
  const nextUsageCount = stored.usageCount + 1;
  const status = buildMapUsageStatus(nextUsageCount, limit, isGuest);

  await writeStoredUsage(identifier, usageType, { usageCount: nextUsageCount, updatedAt: Date.now() });
  void syncToSupabase(identifier, nextUsageCount, usageType);
  emitUsageChange();
  return status;
}

export async function resetMapUsage(userKey?: string | null, usageType = 'eta') {
  const safeKey = userKey || 'anonymous';
  await AsyncStorage.removeItem(getUsageStorageKey(safeKey, usageType));
  emitUsageChange();
}
