import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../context/AuthContext';
import { getDeviceId } from '../utils/deviceId';
import {
  getLocalMapUsageStatus,
  getMapUsageStatus,
  subscribeUsageChange,
  GUEST_TRIAL_LIMIT,
  type MapUsageStatus,
} from '../services/mapUsageService';

export interface GuestUsageState {
  /** El usuario actual es un invitado sujeto al cupo de prueba. */
  isGuest: boolean;
  /** Aún no se conoce el estado (primera lectura en curso). */
  loading: boolean;
  /** Cupo total de consultas de prueba. */
  limit: number;
  /** Consultas de prueba que le quedan al invitado. */
  remaining: number;
  /** Consultas de prueba ya usadas. */
  usageCount: number;
  /** El invitado agotó su cupo: mapa y ETA quedan bloqueados. */
  exhausted: boolean;
  /** Fuerza una relectura del estado de uso. */
  refresh: () => void;
}

/**
 * Estado del cupo de prueba de un invitado (consultas de mapa/ETA que gastan backend).
 *
 * Para usuarios registrados devuelve `isGuest: false` y nunca se marca como agotado: el cupo
 * de prueba solo aplica a invitados. Se refresca automáticamente cuando se consume o reinicia
 * una consulta (vía `subscribeUsageChange`), de modo que el banner de usos y el bloqueo del
 * mapa reflejan el valor en vivo sin sondeo.
 */
export function useGuestUsage(eventType: 'eta' | 'route' = 'eta'): GuestUsageState {
  const { isAnonymous, loading: authLoading, profile, user } = useAuth();
  const isGuest = !authLoading && isAnonymous;

  const [status, setStatus] = useState<MapUsageStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (authLoading) {
      return;
    }

    if (!isGuest) {
      setStatus(null);
      setLoading(false);
      return;
    }

    try {
      const deviceId = await getDeviceId();
      // Para invitados la clave de uso es el deviceId (mismo criterio que useDynamicETA),
      // así dos invitados en dispositivos distintos no comparten el cupo 'anonymous'.
      const usageUserKey = profile?.uid || user?.uid || deviceId;

      // 1) Estado local primero: es instantáneo (solo AsyncStorage), así el arranque
      //    conoce de inmediato si el cupo está agotado y no hay parpadeo mapa→banner.
      const local = await getLocalMapUsageStatus({ eventType, userKey: usageUserKey, isGuest: true });
      setStatus(local);
      setLoading(false);

      // 2) Reconciliación remota (Supabase) en segundo plano: puede tardar por red y
      //    NO debe bloquear la carga inicial. Actualiza el estado si difiere.
      getMapUsageStatus({ eventType, userKey: usageUserKey, isGuest: true })
        .then((remote) => setStatus(remote))
        .catch(() => {
          // Si falla la reconciliación, mantenemos el estado local ya mostrado.
        });
    } catch {
      // Si falla incluso la lectura local, dejamos de cargar con el último estado conocido.
      setLoading(false);
    }
  }, [authLoading, isGuest, eventType, profile?.uid, user?.uid]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const unsubscribe = subscribeUsageChange(() => {
      void refresh();
    });
    return unsubscribe;
  }, [refresh]);

  return {
    isGuest,
    loading: loading && isGuest,
    limit: status?.limit ?? GUEST_TRIAL_LIMIT,
    remaining: status?.remaining ?? GUEST_TRIAL_LIMIT,
    usageCount: status?.usageCount ?? 0,
    exhausted: isGuest && status ? !status.allowed : false,
    refresh: () => {
      void refresh();
    },
  };
}
