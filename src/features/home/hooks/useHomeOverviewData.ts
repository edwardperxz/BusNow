import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import busTrackingService, { BusLocation } from '../../../services/firebaseBusTracking';
import { getRoutes } from '../../../services/routesApi';
import { HomeStat } from '../types';
import { useSettings } from '../../../context/SettingsContext';

function extractFrequencyMinutes(frequency: string): number | null {
  const match = frequency.match(/\d+/);
  if (!match) {
    return null;
  }

  const minutes = Number(match[0]);
  return Number.isFinite(minutes) ? minutes : null;
}

export function useHomeOverviewData() {
  const { t } = useSettings();
  const routesQuery = useQuery({
    queryKey: ['routes'],
    queryFn: getRoutes,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const [activeBuses, setActiveBuses] = useState<BusLocation[]>([]);
  const [busesLoading, setBusesLoading] = useState(true);
  const [busesError, setBusesError] = useState<Error | null>(null);

  useEffect(() => {
    const unsubscribe = busTrackingService.onActiveBuses(
      (list) => {
        setActiveBuses(list);
        setBusesLoading(false);
        setBusesError(null);
      },
      (error) => {
        console.warn('[Home] No se pudieron leer buses activos', error);
        setActiveBuses([]);
        setBusesLoading(false);
        setBusesError(error instanceof Error ? error : new Error('No se pudieron leer buses activos'));
      },
      { onlyActive: true }
    );

    return () => {
      unsubscribe && unsubscribe();
    };
  }, []);

  const stats = useMemo<HomeStat[]>(() => {
    const routes = routesQuery.data ?? [];
    const routeFrequencyMinutes = routes
      .map((route) => extractFrequencyMinutes(route.frequency))
      .filter((value): value is number => typeof value === 'number');

    const averageFrequencyMinutes = routeFrequencyMinutes.length
      ? Math.round(routeFrequencyMinutes.reduce((sum, value) => sum + value, 0) / routeFrequencyMinutes.length)
      : null;

    return [
      { label: t('home.statActiveBuses'), value: String(activeBuses.length), color: '#003D2D' },
      { label: t('home.statAvailableRoutes'), value: String(routes.length), color: '#163C78' },
      {
        label: t('home.statAverageTime'),
        value: averageFrequencyMinutes ? `${averageFrequencyMinutes} min` : '--',
        color: '#E09F3E',
      },
    ];
  }, [activeBuses.length, routesQuery.data, t]);

  return {
    stats,
    loading: routesQuery.isLoading || routesQuery.isFetching || busesLoading,
    error: routesQuery.error ?? busesError,
    refetch: routesQuery.refetch,
  };
}
