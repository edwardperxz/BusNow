import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { Alert } from 'react-native';

import busTrackingService, { BusLocation } from '../../../services/firebaseBusTracking';
import { haversineDistanceMeters } from '../../../utils/geo';
import { getRouteDetail, getRoutes } from '../../../services/routesApi';
import { RouteItem } from '../../routes/types';
import {
  MapCoordinate,
  MapRegion,
  RoutePoint,
  SelectedPlace,
} from '../types';
import { DEFAULT_MAP_COORDINATES } from '../constants';
import { DEMO_BUS_ID, ENABLE_TEST_FEATURES } from '../../../demo/demoConfig';
import { buildRouteMapShape } from '../utils/routeShape';
import { distanceToPolylineMeters } from '../../../utils/geo';


export function useMapScreenState() {
  const [region, setRegion] = useState<MapRegion>(DEFAULT_MAP_COORDINATES);
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlace | null>(null);
  const [routeCoordinates, setRouteCoordinates] = useState<MapCoordinate[]>([]);
  const [routeOrigin, setRouteOrigin] = useState<RoutePoint | null>(null);
  const [routeDestination, setRouteDestination] = useState<RoutePoint | null>(null);
  const [passengerPoint, setPassengerPoint] = useState<MapCoordinate | null>(null);
  const [simulatedBusLocation, setSimulatedBusLocation] = useState<MapCoordinate | null>(null);
  const [availableRoutes, setAvailableRoutes] = useState<RouteItem[]>([]);
  const [activeRouteId, setActiveRouteId] = useState<string | null>(null);
  const [buses, setBuses] = useState<BusLocation[]>([]);
  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);
  const [singleRouteId, setSingleRouteId] = useState<string | null>(null);

  const routesQuery = useQuery({
    queryKey: ['routes'],
    queryFn: getRoutes,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const routeDetailQuery = useQuery({
    queryKey: ['route-detail', activeRouteId],
    queryFn: () => (activeRouteId ? getRouteDetail(activeRouteId) : Promise.resolve(null)),
    enabled: Boolean(activeRouteId),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    initializeLocation();
  }, []);

  useEffect(() => {
    const unsubscribe = busTrackingService.onActiveBuses(
      (list) => {
        const nextList = [...list];
        const hasSimulatedBus = nextList.some((bus) => bus.busId === DEMO_BUS_ID);

        if (ENABLE_TEST_FEATURES && !hasSimulatedBus && simulatedBusLocation) {
          nextList.push({
            busId: DEMO_BUS_ID,
            routeId: activeRouteId || 'demo-route',
            driverUid: 'demo-driver',
            latitude: simulatedBusLocation.latitude,
            longitude: simulatedBusLocation.longitude,
            heading: 90,
            speed: 35,
            status: 'active',
            isActive: true,
            busLabel: DEMO_BUS_ID,
            updatedAt: Date.now(),
          });
        }

        setBuses(nextList);
        if (selectedBusId && !nextList.find((b) => b.busId === selectedBusId)) {
          setSelectedBusId(null);
        }
      },
      (error) => {
        console.warn('[Map] No se pudieron leer buses desde Firestore. Usando fallback local.', error);
        if (ENABLE_TEST_FEATURES && simulatedBusLocation) {
          setBuses([
            {
              busId: DEMO_BUS_ID,
              routeId: activeRouteId || 'demo-route',
              driverUid: 'demo-driver',
              latitude: simulatedBusLocation.latitude,
              longitude: simulatedBusLocation.longitude,
              heading: 90,
              speed: 35,
              status: 'active',
              isActive: true,
              busLabel: DEMO_BUS_ID,
              updatedAt: Date.now(),
            },
          ]);
        }
      },
      {
        routeId: activeRouteId ?? undefined,
        onlyActive: true,
      }
    );

    return () => {
      unsubscribe && unsubscribe();
    };
  }, [selectedBusId, activeRouteId, simulatedBusLocation]);

  useEffect(() => {
    const selectedBus = buses.find((bus) => bus.busId === selectedBusId);
    if (selectedBus?.routeId) {
      if (selectedBus.routeId !== activeRouteId) {
        setActiveRouteId(selectedBus.routeId);
      }
    }
  }, [buses, selectedBusId, activeRouteId]);

  useEffect(() => {
    if (selectedBusId || buses.length === 0) {
      return;
    }

    const preferredBus = buses.find((bus) => bus.busId === DEMO_BUS_ID) ?? buses[0];
    if (preferredBus) {
      setSelectedBusId(preferredBus.busId);
    }
  }, [buses, selectedBusId]);

  useEffect(() => {
    if (routesQuery.data && routesQuery.data.length > 0) {
      const nextRoutes = routesQuery.data.filter((route) => Boolean(route?.id) && Boolean(route?.name));
      setAvailableRoutes(nextRoutes);

      if (nextRoutes.length === 0) {
        setActiveRouteId(null);
        setSingleRouteId(null);
        return;
      }

      const preferredRouteId = singleRouteId ?? nextRoutes[0].id;
      const preferredRouteExists = nextRoutes.some((route) => route.id === preferredRouteId);
      const resolvedRouteId = preferredRouteExists ? preferredRouteId : nextRoutes[0].id;

      setSingleRouteId(resolvedRouteId);
      if (!activeRouteId || activeRouteId !== resolvedRouteId) {
        setActiveRouteId(resolvedRouteId);
      }
    }
  }, [routesQuery.data, activeRouteId, singleRouteId]);

  useEffect(() => {
    if (routeDetailQuery.data) {
      applyRouteData(routeDetailQuery.data);
      return;
    }

    if (activeRouteId && routeDetailQuery.isError) {
      console.warn('[Map] Error obteniendo ruta desde backend. Usando fallback local.', routeDetailQuery.error);
      applyFallbackRoute();
    }
  }, [activeRouteId, routeDetailQuery.data, routeDetailQuery.error, routeDetailQuery.isError]);

  useEffect(() => {
    if (!passengerPoint || availableRoutes.length === 0) {
      return;
    }

    const selectableRoutes = availableRoutes.filter((route) => route.isActive !== false && route.status !== 'maintenance');
    if (selectableRoutes.length === 0) {
      return;
    }

    let cancelled = false;

    const selectNearestRoute = async () => {
      try {
        const candidates = await Promise.all(
          selectableRoutes.map(async (route) => {
            const routeDetail = await getRouteDetail(route.id);
            if (!routeDetail) {
              return null;
            }

            const routeShape = buildRouteMapShape(routeDetail);
            if (routeShape.coordinates.length === 0) {
              return null;
            }

            return {
              routeId: route.id,
              distanceMeters: distanceToPolylineMeters(passengerPoint, routeShape.coordinates),
            };
          })
        );

        const validCandidates = candidates.filter((candidate): candidate is { routeId: string; distanceMeters: number } => Boolean(candidate));
        if (validCandidates.length === 0 || cancelled) {
          return;
        }

        validCandidates.sort((a, b) => a.distanceMeters - b.distanceMeters);
        const nearestRoute = validCandidates[0];

        if (nearestRoute.routeId && nearestRoute.routeId !== activeRouteId) {
          setActiveRouteId(nearestRoute.routeId);
        }
      } catch (error) {
        console.warn('[Map] No se pudo seleccionar la ruta más cercana.', error);
      }
    };

    void selectNearestRoute();

    return () => {
      cancelled = true;
    };
  }, [activeRouteId, availableRoutes, passengerPoint]);

  const applyFallbackRoute = () => {
    setRouteCoordinates([]);
    setRouteOrigin(null);
    setRouteDestination(null);
    setSimulatedBusLocation(null);
  };

  const initializeLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permisos requeridos', 'Necesitamos acceso a tu ubicación', [
          { text: 'OK', style: 'cancel' },
        ]);
        setIsLoading(false);
        return;
      }

      const currentLocation = await Location.getCurrentPositionAsync({});
      setLocation(currentLocation);
      setRegion({
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      });
    } catch (error) {
      console.error('Error al obtener ubicación:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const applyRouteData = (route: Awaited<ReturnType<typeof getRouteDetail>>) => {
    if (!route) {
      applyFallbackRoute();
      return;
    }

    const routeMapShape = buildRouteMapShape(route);
    const routeStops = route.stops ?? [];
    const firstStop = routeStops.find((stop) => Number.isFinite(stop.coordinates?.latitude) && Number.isFinite(stop.coordinates?.longitude));

    setRouteCoordinates(routeMapShape.coordinates);
    setRouteOrigin(routeMapShape.origin);
    setRouteDestination(routeMapShape.destination);
    setSimulatedBusLocation(
      firstStop
        ? { latitude: firstStop.coordinates.latitude, longitude: firstStop.coordinates.longitude }
        : null
    );
  };

  const selectRoute = (routeId: string) => {
    if (!routeId || routeId === activeRouteId) {
      return;
    }

    setSingleRouteId(routeId);
    setSelectedBusId(null);
    setActiveRouteId(routeId);
  };

  const cycleRoute = (direction: 'previous' | 'next') => {
    if (availableRoutes.length <= 1) {
      return;
    }

    const currentIndex = availableRoutes.findIndex((route) => route.id === activeRouteId);
    const safeIndex = currentIndex >= 0 ? currentIndex : 0;
    const delta = direction === 'next' ? 1 : -1;
    const nextIndex = (safeIndex + delta + availableRoutes.length) % availableRoutes.length;
    selectRoute(availableRoutes[nextIndex].id);
  };

  const activeRouteName = availableRoutes.find((route) => route.id === activeRouteId)?.name ?? null;
  const loadingRoute = useMemo(
    () => routesQuery.isLoading || routesQuery.isFetching || routeDetailQuery.isLoading || routeDetailQuery.isFetching,
    [routeDetailQuery.isFetching, routeDetailQuery.isLoading, routesQuery.isFetching, routesQuery.isLoading]
  );

  const stopLocation: MapCoordinate | null = passengerPoint;

  return {
    region,
    setRegion,
    location,
    isLoading,
    selectedPlace,
    setSelectedPlace,
    routeCoordinates,
    routeOrigin,
    routeDestination,
    availableRoutes,
    activeRouteId,
    activeRouteName,
    selectRoute,
    cycleRoute,
    loadingRoute,
    buses,
    selectedBusId,
    setSelectedBusId,
    stopLocation,
    defaultCoordinates: DEFAULT_MAP_COORDINATES,
    passengerPoint,
    setPassengerPoint,
    simulatedBusLocation,
  };
}
