import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RouteData } from '../types';
import { getRouteDetail } from '../../../services/routesApi';

export function useRouteDetailData(routeId?: string, routeProp?: RouteData) {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [selectedStop, setSelectedStop] = useState<string | null>(null);

  const query = useQuery<RouteData | null>({
    queryKey: ['route-detail', routeId],
    queryFn: () => (routeId ? getRouteDetail(routeId) : Promise.resolve(routeProp ?? null)),
    enabled: Boolean(routeId),
    initialData: routeProp,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  // Ruta base: la del backend o, si se pasó directamente por prop, esa. Nunca datos inventados.
  // Los horarios son salidas por sentido, no por parada: los pinta `RouteSchedulesCard`.
  const route: RouteData | null = query.data ?? routeProp ?? null;

  const loadingRoute = query.isLoading || query.isFetching;

  // Una consulta en pausa (sin red) sin datos es un fallo, no una ruta inexistente.
  const error = query.error ?? (query.isPaused && !route ? query.failureReason ?? new Error('offline') : null);

  // La ruta no existe cuando la consulta terminó sin error, sin datos y sin prop de respaldo.
  const notFound = Boolean(routeId) && !loadingRoute && !error && !route;

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  return {
    route,
    loadingRoute,
    notFound,
    selectedStop,
    setSelectedStop,
    currentTime,
    error,
    refetch: query.refetch,
  };
}
