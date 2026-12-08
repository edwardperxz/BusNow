import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { getActiveIncidents } from '../../../services/incidentService';
import { getVisibleIncidents } from '../utils/incidents';

const REFRESH_MS = 60_000;

/** Incidentes activos (de una ruta, o todos), refrescados cada minuto mientras se miran. */
export function useActiveIncidents(routeId?: string | null) {
  const query = useQuery({
    queryKey: ['incidents', routeId ?? 'all'],
    queryFn: () => getActiveIncidents(routeId),
    staleTime: 30_000,
    refetchInterval: REFRESH_MS,
  });

  const incidents = useMemo(
    () => getVisibleIncidents(query.data ?? [], Date.now()),
    // Las marcas de tiempo fuerzan a re-evaluar la expiración en cada refresco, aun fallido.
    [query.data, query.dataUpdatedAt, query.errorUpdatedAt]
  );

  return {
    incidents,
    loading: query.isLoading,
    /** Solo es un estado de error si no hay nada anterior que enseñar. */
    failed: (query.isError || query.isPaused) && query.data === undefined,
    refetch: () => {
      void query.refetch();
    },
  };
}
