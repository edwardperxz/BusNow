import { useCallback, useEffect, useState } from 'react';
import { RouteItem, RouteData, RouteStop } from '../../routes/types';
import { listTransportRoutes, clearTransportGraphCache } from '../../../services/supabaseTransport';
import type { RouteSearchResult } from '../../../services/supabaseTransport';
import { translate } from '../../../services/i18n';

function mapToRouteItem(route: RouteSearchResult['route']): RouteItem {
  return {
    id: route.id,
    name: route.name,
    code: route.id,
    origin: route.origin,
    midpoint: '',
    destination: route.destination,
    frequency: '',
    fare: '',
    status: 'active',
    activeBuses: 0,
    isActive: true,
    geometryPolyline: route.polyline ?? '',
    anchorPointsCount: 0,
  };
}

function mapToRouteData(result: RouteSearchResult): RouteData {
  const item = mapToRouteItem(result.route);
  const stops: RouteStop[] = result.routeStops
    .sort((a, b) => a.stopOrder - b.stopOrder)
    .map((rs) => ({
      id: rs.stopId,
      name: rs.stop.name,
      time: '',
      coordinates: {
        latitude: Number(rs.stop.lat ?? 0),
        longitude: Number(rs.stop.lng ?? 0),
      },
      isActive: true,
      order: rs.stopOrder,
    }))
    .filter((s) => Number.isFinite(s.coordinates.latitude) && Number.isFinite(s.coordinates.longitude));

  return {
    ...item,
    startPoint: result.route.origin,
    endPoint: result.route.destination,
    anchorPoints: [],
    stops,
  };
}

export function useDriverRoutes() {
  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [routeDetails, setRouteDetails] = useState<Map<string, RouteData>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | string | null>(null);

  const loadRoutes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await listTransportRoutes();
      const items: RouteItem[] = [];
      const details = new Map<string, RouteData>();

      for (const result of results) {
        items.push(mapToRouteItem(result.route));
        details.set(result.route.id, mapToRouteData(result));
      }

      setRoutes(items);
      setRouteDetails(details);
    } catch (e: any) {
      const err = e instanceof Error ? e : new Error(e?.message ?? translate('system.routesLoadFailed'));
      console.error('[useDriverRoutes]', err.message);
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoutes();
  }, [loadRoutes]);

  const getRouteById = useCallback(
    (id: string): RouteData | null => {
      return routeDetails.get(id) ?? null;
    },
    [routeDetails],
  );

  const refetch = useCallback(() => {
    clearTransportGraphCache();
    void loadRoutes();
  }, [loadRoutes]);

  return { routes, getRouteById, loading, error, refetch };
}
