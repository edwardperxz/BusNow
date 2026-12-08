import { useEffect, useMemo, useState } from 'react';
import firebaseBusTracking, { BusLocation } from '../../../services/firebaseBusTracking';
import { translate } from '../../../services/i18n';

interface RouteActiveBuses {
  buses: BusLocation[];
  count: number;
  /** Bus con la actualización más reciente (para calcular ETA). */
  primaryBus: BusLocation | null;
  /** Marca de tiempo (ms) de la última ubicación conocida entre todos los buses. */
  lastUpdatedAt: number | null;
  loading: boolean;
  error: Error | null;
}

/**
 * Suscribe a los buses en tiempo real de una ruta (Firestore vía firebaseBusTracking).
 * Degrada con seguridad si Firebase no está configurado y limpia la suscripción al desmontar.
 */
export function useRouteActiveBuses(routeId?: string): RouteActiveBuses {
  const [buses, setBuses] = useState<BusLocation[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(routeId));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!routeId) {
      setBuses([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = firebaseBusTracking.onActiveBuses(
      (list) => {
        setBuses(list);
        setLoading(false);
      },
      (subscriptionError) => {
        setError(
          subscriptionError instanceof Error
            ? subscriptionError
            : new Error(translate('system.liveStatusFailed'))
        );
        setLoading(false);
      },
      { routeId, onlyActive: true }
    );

    return () => {
      unsubscribe?.();
    };
  }, [routeId]);

  const primaryBus = useMemo(() => {
    if (buses.length === 0) return null;
    return buses.reduce((latest, current) =>
      current.updatedAt > latest.updatedAt ? current : latest
    );
  }, [buses]);

  const lastUpdatedAt = primaryBus?.updatedAt ?? null;

  return {
    buses,
    count: buses.length,
    primaryBus,
    lastUpdatedAt,
    loading,
    error,
  };
}
