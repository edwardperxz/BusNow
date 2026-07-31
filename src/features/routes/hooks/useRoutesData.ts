import { useQuery } from '@tanstack/react-query';
import { RouteItem } from '../types';
import { getRoutes } from '../../../services/routesApi';

export function useRoutesData() {
  const query = useQuery<RouteItem[]>({
    queryKey: ['routes'],
    queryFn: getRoutes,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  return {
    routes: query.data ?? [],
    loading: query.isLoading || query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
