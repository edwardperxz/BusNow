import { useEffect, useCallback, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';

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
import { DAVID_TERMINAL_COORDINATES, DEFAULT_MAP_COORDINATES, STATIC_BUS_ID_PREFIX, STATIC_BUS_LABEL } from '../constants';
import { DEMO_BUS_ID, DEMO_PATH, DEMO_ROUTE_ID, DEMO_STOPS, ENABLE_TEST_FEATURES } from '../../../demo/demoConfig';
import { buildRouteMapShape } from '../utils/routeShape';
import { distanceToPolylineMeters } from '../../../utils/geo';
import { selectBusTowardStop } from '../utils/selectBus';
import { nearestRouteByShape } from '../utils/nearestRoute';
import { MapStopMarker } from '../components/OpenFreeMapView.types';
import { DestinationRouteSuggestion } from '../../../services/supabaseTransport';


export function useMapScreenState() {
  const queryClient = useQueryClient();
  const [region, setRegion] = useState<MapRegion>(DEFAULT_MAP_COORDINATES);
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  /**
   * El usuario denegó el permiso de ubicación (o el navegador lo bloqueó). Sin esto, `location`
   * se quedaba en `null` para siempre y la interfaz mostraba "Localizando…" indefinidamente, sin
   * decir qué pasaba ni ofrecer salida.
   */
  const [locationDenied, setLocationDenied] = useState(false);
  const [locationRetrying, setLocationRetrying] = useState(false);
  /** false = el sistema ya no muestra su diálogo: solo queda activarlo desde Ajustes. */
  const [canAskLocation, setCanAskLocation] = useState(true);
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
  const [routeLocked, setRouteLocked] = useState(false);
  // Sugerencia activa del flujo de destino: ruta + parada de abordaje + parada de bajada.
  const [activeSuggestion, setActiveSuggestion] = useState<DestinationRouteSuggestion | null>(null);
  // Dirección del bus seguido respecto a la parada: true = aún no la rebasó; false = ya pasó
  // (se muestra el más cercano como último recurso); null = no hay bus seguido.
  const [busApproaching, setBusApproaching] = useState<boolean | null>(null);

  // Parada donde el pasajero ABORDA el bus. Objetivo del ETA: "¿cuándo llega el bus a mí?".
  const boardingStop = useMemo<MapCoordinate | null>(() => {
    const originStop = activeSuggestion?.originStop;
    if (!originStop || !Number.isFinite(originStop.lat) || !Number.isFinite(originStop.lng)) {
      return null;
    }
    return { latitude: Number(originStop.lat), longitude: Number(originStop.lng) };
  }, [activeSuggestion]);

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

  // Al volver de Ajustes con el permiso recién concedido, se recoge sin pedir nada otra vez.
  useEffect(() => {
    if (!locationDenied) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void Location.getForegroundPermissionsAsync().then(({ status }) => {
        if (status === 'granted') void initializeLocation();
      });
    });
    return () => subscription.remove();
  }, [locationDenied]);

  // Solo las funciones de prueba usan el bus simulado; fuera de ellas no debe reabrir la escucha.
  const testBusLocation = ENABLE_TEST_FEATURES ? simulatedBusLocation : null;

  useEffect(() => {
    // El mapa no dibuja la flota: sin una ruta elegida no hay nada que escuchar. En las funciones de
    // prueba la ruta se activa sola.
    if (!activeRouteId && !testBusLocation) {
      setBuses([]);
      return;
    }

    const unsubscribe = busTrackingService.onActiveBuses(
      (list) => {
        const nextList = [...list];
        const hasSimulatedBus = nextList.some((bus) => bus.busId === DEMO_BUS_ID);

        if (!hasSimulatedBus && testBusLocation) {
          nextList.push({
            busId: DEMO_BUS_ID,
            routeId: activeRouteId || 'demo-route',
            driverUid: 'demo-driver',
            latitude: testBusLocation.latitude,
            longitude: testBusLocation.longitude,
            heading: 90,
            speed: 35,
            status: 'active',
            isActive: true,
            busLabel: DEMO_BUS_ID,
            updatedAt: Date.now(),
          });
        }

        setBuses(nextList);
        setSelectedBusId((current) =>
          current && !nextList.some((b) => b.busId === current) ? null : current
        );
      },
      (error) => {
        console.warn('[Map] No se pudieron leer buses desde Firestore. Usando fallback local.', error);
        if (testBusLocation) {
          setBuses([
            {
              busId: DEMO_BUS_ID,
              routeId: activeRouteId || 'demo-route',
              driverUid: 'demo-driver',
              latitude: testBusLocation.latitude,
              longitude: testBusLocation.longitude,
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
  }, [activeRouteId, testBusLocation]);

  // MVP: si no hay buseros reales para la ruta activa, se sintetiza un bus estático en el
  // terminal de origen para poder calcular el ETA. Los buses reales tienen prioridad.
  const effectiveBuses = useMemo<BusLocation[]>(() => {
    if (buses.length > 0) {
      return buses;
    }
    if (activeRouteId && routeOrigin) {
      return [
        {
          busId: `${STATIC_BUS_ID_PREFIX}${activeRouteId}`,
          routeId: activeRouteId,
          latitude: routeOrigin.latitude,
          longitude: routeOrigin.longitude,
          status: 'active',
          isActive: true,
          busLabel: STATIC_BUS_LABEL,
          updatedAt: Date.now(),
        },
      ];
    }
    return [];
  }, [buses, activeRouteId, routeOrigin]);

  useEffect(() => {
    if (routeLocked) {
      return;
    }
    const selectedBus = effectiveBuses.find((bus) => bus.busId === selectedBusId);
    if (selectedBus?.routeId) {
      if (selectedBus.routeId !== activeRouteId) {
        setActiveRouteId(selectedBus.routeId);
      }
    }
  }, [effectiveBuses, selectedBusId, activeRouteId, routeLocked]);

  // Arranque ligero: NO se auto-selecciona ningún bus al abrir la app. El trazado de una ruta y el
  // cálculo de ETA son trabajo pesado que solo debe ocurrir cuando el usuario lo pide (tocar un bus
  // en el mapa o buscar un destino). Hasta entonces el mapa solo muestra la ubicación y los buses.

  // Selección direccional (modo viaje): elige el bus de la ruta que se aproxima a la parada de
  // abordaje (aún no la rebasó) para responder "¿cuándo llega el bus a mí?".
  useEffect(() => {
    if (!routeLocked || !boardingStop) {
      return;
    }

    const result = selectBusTowardStop({
      buses: effectiveBuses,
      boardingStop,
      routeCoordinates,
    });

    setSelectedBusId(result?.busId ?? null);
    setBusApproaching(result ? result.approaching : null);
  }, [buses, boardingStop, routeCoordinates, routeLocked]);

  // Solo se puebla la lista de rutas disponibles (necesaria para los controles de navegación).
  // NO se activa ninguna ruta automáticamente al arrancar: activar una ruta descarga su detalle y
  // traza su polyline (trabajo pesado), y eso debe esperar a que el usuario lo solicite.
  useEffect(() => {
    if (!routesQuery.data) {
      return;
    }

    const nextRoutes = routesQuery.data.filter((route) => Boolean(route?.id) && Boolean(route?.name));
    setAvailableRoutes(nextRoutes);

    // Si la ruta activa/seleccionada ya no existe tras un refetch, se limpia la selección.
    if (nextRoutes.length === 0) {
      setActiveRouteId(null);
      setSingleRouteId(null);
    }
  }, [routesQuery.data]);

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
    if (routeLocked) {
      return;
    }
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
        let nearestRouteId = nearestRouteByShape(passengerPoint, selectableRoutes);

        // Solo si ninguna ruta trae trazado se recurre a sus paradas, pidiendo cada detalle.
        if (!nearestRouteId) {
          const candidates = await Promise.all(
            selectableRoutes.map(async (route) => {
              const routeDetail = await queryClient.fetchQuery({
                queryKey: ['route-detail', route.id],
                queryFn: () => getRouteDetail(route.id),
                staleTime: 60_000,
                gcTime: 5 * 60_000,
              });
              const coordinates = routeDetail ? buildRouteMapShape(routeDetail).coordinates : [];
              return coordinates.length
                ? { routeId: route.id, distanceMeters: distanceToPolylineMeters(passengerPoint, coordinates) }
                : null;
            })
          );
          const valid = candidates.filter((c): c is { routeId: string; distanceMeters: number } => Boolean(c));
          valid.sort((a, b) => a.distanceMeters - b.distanceMeters);
          nearestRouteId = valid[0]?.routeId ?? null;
        }

        if (!cancelled && nearestRouteId && nearestRouteId !== activeRouteId) {
          setActiveRouteId(nearestRouteId);
        }
      } catch (error) {
        console.warn('[Map] No se pudo seleccionar la ruta más cercana.', error);
      }
    };

    void selectNearestRoute();

    return () => {
      cancelled = true;
    };
  }, [activeRouteId, availableRoutes, passengerPoint, routeLocked, queryClient]);

  // Modo demo: configurar trazado y origen/destino de la ruta simulada Boquete ↔ David.
  // Esto permite ver la polyline y las paradas en el mapa sin depender de Supabase.
  useEffect(() => {
    if (!ENABLE_TEST_FEATURES) {
      return;
    }
    // Usar DEMO_PATH como trazado de la ruta
    if (routeCoordinates.length === 0) {
      setRouteCoordinates(DEMO_PATH as MapCoordinate[]);
    }
    // Origen: primera parada (Terminal de Boquete)
    // Destino: última parada (Terminal de David)
    if (!routeOrigin && DEMO_STOPS.length > 0) {
      const first = DEMO_STOPS[0];
      const last = DEMO_STOPS[DEMO_STOPS.length - 1];
      setRouteOrigin({ latitude: first.lat, longitude: first.lng, address: first.name });
      setRouteDestination({ latitude: last.lat, longitude: last.lng, address: last.name });
      // Posicionar bus en la primera parada inicialmente
      setSimulatedBusLocation({ latitude: first.lat, longitude: first.lng });
    }
    // Auto-activar la ruta demo
    if (!activeRouteId) {
      setActiveRouteId(DEMO_ROUTE_ID);
    }
  }, [activeRouteId, routeCoordinates.length, routeOrigin]);

  const lockRoute = (routeId: string) => {
    setRouteLocked(true);
    setSingleRouteId(routeId);
    setSelectedBusId(null);
    setActiveRouteId(routeId);
  };

  // Cierra el viaje o la ruta explorada: el mapa vuelve a quedar limpio.
  const unlockRoute = useCallback(() => {
    setRouteLocked(false);
    setSingleRouteId(null);
    setSelectedBusId(null);
    setBusApproaching(null);
    setActiveRouteId(null);
    setRouteCoordinates([]);
    setRouteOrigin(null);
    setRouteDestination(null);
  }, []);

  const applyFallbackRoute = () => {
    setRouteCoordinates([]);
    setRouteOrigin(null);
    setRouteDestination(null);
    setSimulatedBusLocation(null);
  };

  // La única petición es la del sistema. Si se deniega, la pantalla lo explica en línea y la app
  // sigue funcionando: no se encadena ningún diálogo propio encima.
  const initializeLocation = async () => {
    try {
      const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
      setCanAskLocation(canAskAgain !== false);
      if (status !== 'granted') {
        // Sin permiso de ubicación: se centra el mapa en la Terminal de David como fallback.
        setRegion(DAVID_TERMINAL_COORDINATES);
        setLocationDenied(true);
        setIsLoading(false);
        return;
      }

      const currentLocation = await Location.getCurrentPositionAsync({});
      setLocationDenied(false);
      setLocation(currentLocation);
      setRegion({
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      });
    } catch (error) {
      // No se pudo obtener el GPS: fallback a la Terminal de David.
      console.error('Error al obtener ubicación:', error);
      setRegion(DAVID_TERMINAL_COORDINATES);
      setLocationDenied(true);
    } finally {
      setIsLoading(false);
    }
  };

  /** Vuelve a pedir el permiso desde la interfaz, sin recargar la app. */
  const retryLocation = async () => {
    if (locationRetrying) {
      return;
    }
    setLocationRetrying(true);
    try {
      await initializeLocation();
    } finally {
      setLocationRetrying(false);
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
    if (availableRoutes.length === 0) {
      return;
    }

    const currentIndex = availableRoutes.findIndex((route) => route.id === activeRouteId);
    // Sin ruta activa (arranque): el primer avance activa la primera ruta; retroceder, la última.
    if (currentIndex < 0) {
      const startIndex = direction === 'next' ? 0 : availableRoutes.length - 1;
      selectRoute(availableRoutes[startIndex].id);
      return;
    }

    if (availableRoutes.length <= 1) {
      return;
    }

    const delta = direction === 'next' ? 1 : -1;
    const nextIndex = (currentIndex + delta + availableRoutes.length) % availableRoutes.length;
    selectRoute(availableRoutes[nextIndex].id);
  };

  const activeRouteName = availableRoutes.find((route) => route.id === activeRouteId)?.name ?? null;
  const loadingRoute = useMemo(
    () => routesQuery.isLoading || routesQuery.isFetching || routeDetailQuery.isLoading || routeDetailQuery.isFetching,
    [routeDetailQuery.isFetching, routeDetailQuery.isLoading, routesQuery.isFetching, routesQuery.isLoading]
  );

  const stopLocation: MapCoordinate | null = passengerPoint;

  // Paradas públicas de la ruta activa: puntos fijos que sí se muestran en el mapa (dónde
  // subir/bajar). Es información segura para pasajeros/turistas y no revela la posición del bus.
  // En modo demo se usan las paradas de la ruta Boquete ↔ David.
  const activeRouteStops = useMemo<MapStopMarker[]>(() => {
    // Modo demo: usar paradas de la ruta simulada
    if (ENABLE_TEST_FEATURES) {
      return DEMO_STOPS.map((stop) => ({
        id: stop.name.replace(/\s+/g, '-').toLowerCase(),
        name: stop.name,
        latitude: stop.lat,
        longitude: stop.lng,
        order: stop.order,
      }));
    }
    const stops = routeDetailQuery.data?.stops ?? [];
    return stops
      .filter(
        (stop) =>
          Number.isFinite(stop.coordinates?.latitude) && Number.isFinite(stop.coordinates?.longitude)
      )
      .map((stop) => ({
        id: stop.id,
        name: stop.name,
        latitude: stop.coordinates.latitude,
        longitude: stop.coordinates.longitude,
        order: stop.order,
      }));
  }, [routeDetailQuery.data]);

  // Hay un plan de viaje (parada de abordaje) pero ningún bus activo en la ruta.
  // `buses` ya viene filtrado por la ruta activa desde la suscripción.
  const noBusesActive = Boolean(boardingStop) && buses.length === 0;

  return {
    region,
    setRegion,
    location,
    locationDenied,
    locationRetrying,
    canAskLocation,
    retryLocation,
    isLoading,
    selectedPlace,
    setSelectedPlace,
    routeCoordinates,
    routeOrigin,
    routeDestination,
    activeRouteStops,
    availableRoutes,
    activeRouteId,
    activeRouteName,
    selectRoute,
    cycleRoute,
    lockRoute,
    unlockRoute,
    loadingRoute,
    buses,
    selectedBusId,
    setSelectedBusId,
    stopLocation,
    defaultCoordinates: DEFAULT_MAP_COORDINATES,
    passengerPoint,
    setPassengerPoint,
    simulatedBusLocation,
    activeSuggestion,
    setActiveSuggestion,
    boardingStop,
    busApproaching,
    noBusesActive,
  };
}
