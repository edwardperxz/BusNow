import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import busTrackingService from '../../../services/firebaseBusTracking';
import { getRoutes } from '../../../services/routesApi';
import { HomeStat } from '../types';
import { useSettings } from '../../../context/SettingsContext';
import { getTheme } from '../../../styles/colors';

function extractFrequencyMinutes(frequency: string): number | null {
  const match = frequency.match(/\d+/);
  if (!match) {
    return null;
  }

  const minutes = Number(match[0]);
  return Number.isFinite(minutes) ? minutes : null;
}

export function useHomeOverviewData() {
  const { t, theme } = useSettings();
  const themeColors = getTheme(theme === 'dark');

  const routesQuery = useQuery({
    queryKey: ['routes'],
    queryFn: getRoutes,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  // Solo se muestra la cifra: se cuenta en el servidor en vez de escuchar toda la flota.
  const busesQuery = useQuery({
    queryKey: ['active-bus-count'],
    queryFn: () => busTrackingService.countActiveBuses(),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const activeBusCount = busesQuery.data ?? 0;

  const stats = useMemo<HomeStat[]>(() => {
    const routes = routesQuery.data ?? [];
    const routeFrequencyMinutes = routes
      .map((route) => extractFrequencyMinutes(route.frequency))
      .filter((value): value is number => typeof value === 'number');

    const averageFrequencyMinutes = routeFrequencyMinutes.length
      ? Math.round(routeFrequencyMinutes.reduce((sum, value) => sum + value, 0) / routeFrequencyMinutes.length)
      : null;

    // Colores del tema en lugar de hardcodeados.
    return [
      { label: t('home.statActiveBuses'), value: String(activeBusCount), color: themeColors.busActive },
      { label: t('home.statAvailableRoutes'), value: String(routes.length), color: themeColors.primary },
      {
        label: t('home.statAverageTime'),
        value: averageFrequencyMinutes ? `${averageFrequencyMinutes} min` : '--',
        color: themeColors.accent,
      },
    ];
  }, [activeBusCount, routesQuery.data, t, themeColors.busActive, themeColors.primary, themeColors.accent]);

  return {
    stats,
    loading: routesQuery.isLoading || busesQuery.isLoading,
    refreshing: routesQuery.isRefetching,
    error: routesQuery.error ?? busesQuery.error,
    refetch: () => {
      void busesQuery.refetch();
      return routesQuery.refetch();
    },
  };
}
