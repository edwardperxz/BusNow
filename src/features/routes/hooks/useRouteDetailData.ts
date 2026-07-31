import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RouteData } from '../types';
import { getRouteDetail } from '../../../services/routesApi';

const DEFAULT_ROUTE: RouteData = {
  id: 'ruta-001',
  name: 'Ruta Boquete - David',
  code: 'BD-001',
  origin: 'Boquete',
  midpoint: 'Gualaca',
  destination: 'David',
  startPoint: 'Boquete',
  endPoint: 'David',
  frequency: '15 min',
  fare: '$2.50',
  status: 'active',
  activeBuses: 0,
  isActive: true,
  geometryPolyline: '',
  anchorPointsCount: 0,
  stops: [
    {
      id: '1',
      name: 'Parada Municipalidad',
      time: '7:00 AM',
      coordinates: { latitude: 8.7833, longitude: -82.4333 },
      isActive: true,
    },
    {
      id: '2',
      name: 'Parada Municipalidad',
      time: '7:15 AM',
      coordinates: { latitude: 8.78, longitude: -82.43 },
    },
    {
      id: '3',
      name: 'Parada Parque Central',
      time: '7:15 AM',
      coordinates: { latitude: 8.775, longitude: -82.425 },
    },
    {
      id: '4',
      name: 'Parada Parque Central',
      time: '8:45 AM',
      coordinates: { latitude: 8.77, longitude: -82.42 },
    },
    {
      id: '5',
      name: 'Parada Social Stop',
      time: '8:30 AM',
      coordinates: { latitude: 8.765, longitude: -82.415 },
    },
  ],
};

export function useRouteDetailData(routeId?: string, routeProp?: RouteData) {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [selectedStop, setSelectedStop] = useState<string | null>(null);
  const fallbackRoute = useMemo(() => routeProp ?? DEFAULT_ROUTE, [routeProp]);

  const query = useQuery<RouteData | null>({
    queryKey: ['route-detail', routeId],
    queryFn: () => (routeId ? getRouteDetail(routeId) : Promise.resolve(routeProp ?? DEFAULT_ROUTE)),
    enabled: Boolean(routeId),
    initialData: routeProp,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const route = query.data ?? fallbackRoute;

  return {
    route,
    loadingRoute: query.isLoading || query.isFetching,
    selectedStop,
    setSelectedStop,
    currentTime,
    error: query.error,
    refetch: query.refetch,
  };
}
