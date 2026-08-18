import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RouteData, RouteStop } from '../types';
import { getRouteDetail } from '../../../services/routesApi';
import { getRouteSchedules } from '../../../services/supabaseTransport';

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

  // Horarios desde Supabase (tabla schedules). Si no existe, mapa vacío → sin horario.
  const schedulesQuery = useQuery({
    queryKey: ['route-schedules', routeId],
    queryFn: () => (routeId ? getRouteSchedules(routeId) : Promise.resolve(new Map<string, string>())),
    enabled: Boolean(routeId),
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });

  const scheduleMap = schedulesQuery.data ?? new Map<string, string>();

  // Ruta base: la del backend o, si se pasó directamente por prop, esa. Nunca datos inventados.
  const baseRoute = query.data ?? routeProp ?? null;

  // Fusionar horarios de Supabase con las paradas de la ruta.
  // Si hay horario en Supabase, se usa; si no, se conserva el time del catálogo (posiblemente vacío).
  const stopsWithSchedules = useMemo((): RouteStop[] => {
    if (!baseRoute) return [];
    if (scheduleMap.size === 0) {
      return baseRoute.stops;
    }
    return baseRoute.stops.map((stop) => {
      const scheduleTime = scheduleMap.get(stop.id);
      return scheduleTime ? { ...stop, time: scheduleTime } : stop;
    });
  }, [baseRoute, scheduleMap]);

  // Ruta con paradas enriquecidas por horarios (null si no hay datos reales).
  const route = useMemo((): RouteData | null => {
    if (!baseRoute) return null;
    return { ...baseRoute, stops: stopsWithSchedules };
  }, [baseRoute, stopsWithSchedules]);

  const loadingRoute = query.isLoading || query.isFetching;

  // La ruta no existe cuando la consulta terminó sin error, sin datos y sin prop de respaldo.
  const notFound = Boolean(routeId) && !loadingRoute && !query.error && !route;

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
    error: query.error,
    refetch: query.refetch,
  };
}
