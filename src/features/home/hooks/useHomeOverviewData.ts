import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import busTrackingService, { BusLocation } from '../../../services/firebaseBusTracking';
import { getRoutes } from '../../../services/routesApi';
import { HomeStat } from '../types';
import { useSettings } from '../../../context/SettingsContext';
import { getTheme } from '../../../styles/colors';
import { translate } from '../../../services/i18n';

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
        setBusesError(error instanceof Error ? error : new Error(translate('system.activeBusesFailed')));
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

    // Colores del tema en lugar de hardcodeados.
    return [
      { label: t('home.statActiveBuses'), value: String(activeBuses.length), color: themeColors.busActive },
      { label: t('home.statAvailableRoutes'), value: String(routes.length), color: themeColors.primary },
      {
        label: t('home.statAverageTime'),
        value: averageFrequencyMinutes ? `${averageFrequencyMinutes} min` : '--',
        color: themeColors.accent,
      },
    ];
  }, [activeBuses.length, routesQuery.data, t, themeColors.busActive, themeColors.primary, themeColors.accent]);

  return {
    stats,
    loading: routesQuery.isLoading || busesLoading,
    refreshing: routesQuery.isRefetching,
    error: routesQuery.error ?? busesError,
    refetch: routesQuery.refetch,
  };
}
