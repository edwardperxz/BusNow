import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSearch } from '../context/SearchContext';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { getDeviceId } from '../utils/deviceId';
import { DEMO_MODE } from '../demo/demoConfig';
import { useDynamicETA } from '../hooks/useDynamicETA';
import { useAppTheme } from '../hooks/useAppTheme';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { useMapOverlayState } from '../hooks/useMapOverlayState';
import MapEtaCard from '../features/map/components/MapEtaCard';
import MapControlsPanel from '../features/map/components/MapControlsPanel';
import { useMapScreenState } from '../features/map/hooks/useMapScreenState';
import { SelectedPlace } from '../features/map/types';
import { decodePolyline, encodePolyline } from '../utils/polyline';
import OpenFreeMapView from '../features/map/components/OpenFreeMapView';
import { OpenFreeMapHandle } from '../features/map/components/OpenFreeMapView.types';
import ScreenShell from '../components/layout/ScreenShell';
import OpenSourcePlacesSearch from '../features/map/components/OpenSourcePlacesSearch';
import { MapCoordinate, RoutePoint } from '../features/map/types';
import { SAME_STREET_RADIUS_METERS, DESTINATION_RADIUS_METERS, TRIP_SEGMENT_COLORS } from '../features/map/constants';
import { RouteSearchResult, DestinationRouteSuggestion, RouteLeg, suggestRoutesForDestination, TransportCoordinate, MAX_ALIGHT_WALK_METERS } from '../services/supabaseTransport';
import { getRoadDirections, reversePlaceLookup } from '../services/mapProviders';
import { consumeMapUsage } from '../services/mapUsageService';
import { formatDuration, haversineDistanceMeters, polylineMidpoint } from '../utils/geo';
import { selectBusTowardStop, countStopsBetween } from '../features/map/utils/selectBus';
import { buildBusTrace } from '../features/map/utils/busTrace';
import { useRoadRouteCoordinates } from '../features/map/hooks/useRoadRouteCoordinates';
import { useAnimatedRouteDrawing, AnimatedRouteSegmentInput } from '../features/map/hooks/useAnimatedRouteDrawing';
import NoRouteModal from '../components/NoRouteModal';
import GuestTrialBanner from '../components/GuestTrialBanner';
import {
  getEdgeMargin,
  getControlButtonSize,
  FLOAT_SHADOW,
  PANEL_BORDER_RADIUS,
  Z_LAYERS,
  OVERLAY_BORDER,
} from '../theme/mapOverlayStyles';
import { MapControlButton, MapOverlayContainer } from '../components/map/MapOverlay';
import { MapBadge, MapFloatingPanel } from '../components/map/MapOverlay';
import { getTheme } from '../styles/colors';
import {
  calculateWalkingSegmentToStop,
  calculateWalkingSegmentFromStop,
  isUserAtStop,
  isStopInDirection,
} from '../services/routePlanning';

interface MapSectionProps {
  /**
   * Cuando se provee, se muestra un botón de cierre flotante (Modo híbrido: el mapa se abre bajo
   * demanda desde el panel de ETA y este botón lo colapsa de vuelta al ETA).
   */
  onClose?: () => void;
  /**
   * Cuando se provee (> = 0), muestra un badge de usos restantes en la parte superior del mapa.
   * Solo aplica a invitados.
   */
  guestUsageRemaining?: number;
}

// Paradas por las que se debe trazar el tramo de bus de UN leg del viaje (una sola ruta).
// Cuando el leg es el ÚLTIMO del viaje se incluye una parada extra más allá de la bajada: la
// bajada es la más cercana al destino en línea recta, pero el punto donde la ruta pasa realmente
// más cerca del destino puede caer en el segmento siguiente; esa parada extra garantiza que el
// trazado la cubra (luego `buildBusTrace` recorta el trazo en la proyección exacta). Un leg
// intermedio (antes de un trasbordo) SÍ debe cortar justo en la parada de trasbordo, sin buffer.
function buildLegTraceCoordinates(leg: RouteLeg, isLastLeg: boolean): MapCoordinate[] {
  const originIndex = leg.routeStops.findIndex((item) => item.stopId === leg.originStop.id);
  const destIndex = leg.routeStops.findIndex((item) => item.stopId === leg.destinationStop.id);
  const endIndex = isLastLeg ? Math.min(destIndex + 2, leg.routeStops.length) : destIndex + 1;

  const traceStops =
    originIndex >= 0 && destIndex >= 0
      ? leg.routeStops.slice(originIndex, endIndex).map((item) => item.stop)
      : leg.stopsOnPath;

  return traceStops
    .filter((stop) => Number.isFinite(Number(stop.lat)) && Number.isFinite(Number(stop.lng)))
    .map((stop) => ({ latitude: Number(stop.lat), longitude: Number(stop.lng) }));
}

function buildRoutePointsFromStops(
  stops: Array<{ id: string; name: string; lat: number | null; lng: number | null }>
) {
  const coordinates = stops
    .filter((stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lng))
    .map((stop) => ({ latitude: Number(stop.lat), longitude: Number(stop.lng) }));

  const originStop = stops.find((stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lng));
  const destinationStop = [...stops].reverse().find((stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lng));

  return {
    coordinates,
    origin: originStop
      ? { latitude: Number(originStop.lat), longitude: Number(originStop.lng), address: originStop.name }
      : null,
    destination: destinationStop
      ? { latitude: Number(destinationStop.lat), longitude: Number(destinationStop.lng), address: destinationStop.name }
      : null,
  };
}

/**
 * Mapa interactivo completo de BusNow: búsqueda dual (destino/rutas), buses en tiempo real,
 * paradas, trazado de ruta y tarjeta de ETA. Se usa a pantalla completa (Modo mapa) y dentro de un
 * modal bajo demanda (Modo híbrido, con `onClose`).
 */
export default function MapSection({ onClose, guestUsageRemaining }: MapSectionProps) {
  const { colors } = useAppTheme();
  const { t } = useSettings();
  const insets = useSafeAreaInsets();
  const { isSmallPhone, isTablet, isDesktop, isLandscape } = useResponsiveLayout();
  const overlayState = useMapOverlayState();
  const { setSearchState } = useSearch();
  const { profile, isAnonymous } = useAuth();
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const passengerId = !isAnonymous && profile?.uid ? profile.uid : null;
  const mapRef = useRef<OpenFreeMapHandle>(null);
  const {
    region,
    setRegion,
    location,
    selectedPlace,
    setSelectedPlace,
    routeCoordinates,
    routeOrigin,
    routeDestination,
    activeRouteName,
    lockRoute,
    activeRouteStops,
    activeRouteId,
    buses,
    selectedBusId,
    setSelectedBusId,
    passengerPoint,
    setPassengerPoint,
    defaultCoordinates,
    activeSuggestion,
    setActiveSuggestion,
    boardingStop,
    busApproaching,
    noBusesActive,
  } = useMapScreenState();
  const [searchRouteOrigin, setSearchRouteOrigin] = useState<RoutePoint | null>(null);
  const [searchRouteDestination, setSearchRouteDestination] = useState<RoutePoint | null>(null);
  const [walkingRouteCoordinates, setWalkingRouteCoordinates] = useState<MapCoordinate[]>([]);
  // Tramo a pie desde la ubicación actual del pasajero hasta la parada de abordaje.
  const [originWalkCoordinates, setOriginWalkCoordinates] = useState<MapCoordinate[]>([]);
  const [selectionTarget, setSelectionTarget] = useState<'origin' | 'destination'>('destination');
  const [manualOrigin, setManualOrigin] = useState<{ latitude: number; longitude: number } | null>(null);
  // Petición de trazado de la ruta de bus: paradas del tramo sugerido o polyline almacenada de la ruta.
  const [searchRouteRequest, setSearchRouteRequest] = useState<{ stops: MapCoordinate[]; encodedPolyline?: string | null } | null>(null);
  // Segundo tramo de bus: se puebla cuando el viaje sugerido tiene 1 o 2 trasbordos.
  const [secondSearchRouteRequest, setSecondSearchRouteRequest] = useState<{ stops: MapCoordinate[]; encodedPolyline?: string | null } | null>(null);
  // Tercer tramo de bus: solo se puebla cuando el viaje sugerido tiene 2 trasbordos.
  const [thirdSearchRouteRequest, setThirdSearchRouteRequest] = useState<{ stops: MapCoordinate[]; encodedPolyline?: string | null } | null>(null);
  // Último destino final resuelto: permite recalcular la ruta cuando cambia el origen.
  const [finalDestinationPlace, setFinalDestinationPlace] = useState<SelectedPlace | null>(null);
  // Aviso contextual sobre el mapa (p. ej. "no hay ruta hasta ese lugar").
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  // Dirección del punto tocado como origen (Modo 2): se muestra en el subtítulo del buscador.
  const [originLabel, setOriginLabel] = useState<string | null>(null);
  // Rutas alternativas (mejor primero) para el destino actual; se muestran en la tarjeta de ETA.
  const [alternativeSuggestions, setAlternativeSuggestions] = useState<DestinationRouteSuggestion[]>([]);
  // El usuario está arrastrando el mapa: colapsa el buscador (auto-hide estilo Waze).
  const [isMapInteracting, setIsMapInteracting] = useState(false);
  // Modal de aviso cuando no hay ruta de bus al destino seleccionado.
  const [noRouteModalVisible, setNoRouteModalVisible] = useState(false);

  const openNoRouteModal = useCallback(() => {
    openNoRouteModal();
    overlayState.openModal('noRoute');
  }, [overlayState]);

  const closeNoRouteModal = useCallback(() => {
    setNoRouteModalVisible(false);
    overlayState.closeModal('noRoute');
  }, [overlayState]);
  // Contador para disparar el reset del buscador al cerrar el modal.
  const [noRouteResetKey, setNoRouteResetKey] = useState(0);

  useEffect(() => {
    void getDeviceId().then(setDeviceId);
  }, []);

  // Helper para consumir el cupo de guest trial cuando se hace una petición al backend
  // para resolver rutas o calcular ETAs.
  const consumeGuestTrial = useCallback(() => {
    if (!isAnonymous) {
      return; // Solo aplica a invitados
    }
    void consumeMapUsage({
      eventType: 'eta',
      userKey: deviceId ?? passengerId ?? 'anonymous',
      passengerId,
      isGuest: true,
    }).catch(() => {
      // best-effort: no debe afectar la experiencia
    });
  }, [isAnonymous, deviceId, passengerId]);

  // Trazado de la ruta de bus siguiendo las carreteras (polyline almacenada válida u OSRM).
  const searchRouteCoordinates = useRoadRouteCoordinates({
    stops: searchRouteRequest?.stops ?? [],
    encodedPolyline: searchRouteRequest?.encodedPolyline ?? null,
  });

  // Trazado del segundo y tercer tramo de bus (viaje con 1 o 2 trasbordos). Se llaman siempre
  // (reglas de hooks, cantidad fija); cuando el viaje no llega a ese tramo, la petición es null y
  // esto devuelve un arreglo vacío.
  const secondSearchRouteCoordinates = useRoadRouteCoordinates({
    stops: secondSearchRouteRequest?.stops ?? [],
    encodedPolyline: secondSearchRouteRequest?.encodedPolyline ?? null,
  });
  const thirdSearchRouteCoordinates = useRoadRouteCoordinates({
    stops: thirdSearchRouteRequest?.stops ?? [],
    encodedPolyline: thirdSearchRouteRequest?.encodedPolyline ?? null,
  });

  // El ETA mide el tiempo del bus hasta la parada de abordaje (no hasta el destino final).
  // Fuera del flujo de destino (p. ej. explorar rutas) se usa el punto del pasajero como objetivo.
  const etaStopLocation = boardingStop ?? passengerPoint;

  // Trazado por el que el bus está obligado a circular. Se envía al backend para que el ETA siga la
  // ruta real y no el atajo que devolvería un ruteo libre bus→parada.
  const etaRouteCoordinates =
    searchRouteCoordinates.length >= 2 ? searchRouteCoordinates : routeCoordinates;
  const etaRoutePolyline = useMemo(
    () => (etaRouteCoordinates.length >= 2 ? encodePolyline(etaRouteCoordinates) : undefined),
    [etaRouteCoordinates]
  );

  // Paradas intermedias que el bus debe atender antes de la de abordaje: cada una suma detención.
  const etaStopsAhead = useMemo(() => {
    const bus = buses.find((candidate) => candidate.busId === selectedBusId);
    if (!bus || !etaStopLocation) {
      return undefined;
    }
    return countStopsBetween({
      stops: activeRouteStops,
      busLocation: { latitude: bus.latitude, longitude: bus.longitude },
      boardingStop: etaStopLocation,
      routeCoordinates: etaRouteCoordinates,
    });
  }, [buses, selectedBusId, etaStopLocation, activeRouteStops, etaRouteCoordinates]);

  const { eta, loading: etaLoading, error: etaError, lastUpdatedAt, isStale, refetch: refetchEta } = useDynamicETA({
    busId: selectedBusId || '',
    stopLocation: etaStopLocation,
    enabled: Boolean(selectedBusId && etaStopLocation),
    routePolyline: etaRoutePolyline,
    stopsAheadCount: etaStopsAhead,
    routeId: activeRouteId ?? undefined,
    // El cupo de invitado ya se descontó al resolver el viaje (`consumeGuestTrial` en
    // `applyDestinationSuggestion`): esa es la sesión de seguimiento. Los refrescos en vivo del ETA
    // no vuelven a cobrarse, o esperar un bus diez minutos agotaría la prueba entera.
    skipUsageConsumption: true,
  });

  const etaCoordinates = useMemo(
    () => (eta?.polyline ? decodePolyline(eta.polyline) : []),
    [eta?.polyline]
  );

  const handlePlaceSelect = (place: SelectedPlace) => {
    // NO tocamos el estado del mapa aquí. El centro y los marcadores se aplican
    // solo cuando se confirma que hay ruta (handleDestinationResolved).
    // Guardamos la referencia para el Modo 2 (tap en mapa para origen).
    setFinalDestinationPlace(place);
  };

  // Origen del pasajero para calcular la ruta: punto fijado manualmente o GPS actual.
  const getPassengerOrigin = useCallback((): TransportCoordinate => {
    if (manualOrigin) {
      return manualOrigin;
    }
    if (location) {
      return { latitude: location.coords.latitude, longitude: location.coords.longitude };
    }
    return { latitude: defaultCoordinates.latitude, longitude: defaultCoordinates.longitude };
  }, [manualOrigin, location, defaultCoordinates]);

  // Aplica una sugerencia de ruta (parada de abordaje → bajada) al mapa. Lógica común entre
  // el buscador y el tap en el mapa.
  const applyDestinationSuggestion = useCallback((place: SelectedPlace, suggestion: DestinationRouteSuggestion) => {
    // Destino REAL elegido por el usuario.
    const realDestination: MapCoordinate = {
      latitude: Number(place.latitude),
      longitude: Number(place.longitude),
    };

    // Consume el cupo de guest trial: esta función se llama tras resolver una ruta con el backend.
    consumeGuestTrial();

    // Verificar que la parada de abordaje esté en dirección al destino desde la ubicación del pasajero
    const passengerOrigin = getPassengerOrigin();
    const destCoord: TransportCoordinate = {
      latitude: Number(place.latitude),
      longitude: Number(place.longitude),
    };
    const boardingStopCoord: TransportCoordinate = {
      latitude: suggestion.originStop.lat ?? 0,
      longitude: suggestion.originStop.lng ?? 0,
    };

    // Si la parada de abordaje no está en dirección al destino, se muestra un aviso
    const boardingStopInDirection = isStopInDirection(
      passengerOrigin,
      destCoord,
      boardingStopCoord
    );

    if (!boardingStopInDirection) {
      console.warn('[Map] La parada de abordaje no está en dirección al destino:', suggestion.originStop.name);
    }

    setMapNotice(null);
    // El punto destino en el mapa es el lugar real buscado.
    setSelectedPlace(place);
    setFinalDestinationPlace(place);
    setPassengerPoint(realDestination);
    // Guarda la sugerencia: de aquí se deriva la parada de abordaje (objetivo del ETA).
    setActiveSuggestion(suggestion);
    // Fija la ruta sugerida: una sola ruta a la vez, sin revertir.
    lockRoute(suggestion.route.id);

    // Origen/destino mostrados en el mapa: parada de abordaje del PRIMER tramo y parada de bajada
    // del ÚLTIMO tramo (para un viaje directo son el mismo único tramo).
    setSearchRouteOrigin({
      latitude: Number(suggestion.originStop.lat),
      longitude: Number(suggestion.originStop.lng),
      address: suggestion.originStop.name,
    });
    // Si la ruta pasa cerca del destino sin una parada formal ahí, la bajada real es ese punto
    // sobre el trazado (`alightPoint`), no la parada (lejana) más cercana en línea recta.
    setSearchRouteDestination(
      suggestion.alightPoint
        ? {
            latitude: suggestion.alightPoint.latitude,
            longitude: suggestion.alightPoint.longitude,
            address: t('map.markerAlightStop'),
          }
        : {
            latitude: Number(suggestion.destinationStop.lat),
            longitude: Number(suggestion.destinationStop.lng),
            address: suggestion.destinationStop.name,
          }
    );

    // El trazado del bus sigue las carreteras (OSRM) a través de las paradas de CADA tramo. El
    // número de tramos de bus depende de `suggestion.legs`: 1 en un viaje directo, hasta 3 con dos
    // trasbordos. El bus NUNCA se desvía hacia el destino: el último tramo termina exactamente
    // donde la ruta toca el radio del destino (proyección, ver `busTraceCoordinates`); si el
    // destino queda lejos de ahí, se dibuja un tramo a pie. Se itera TODOS los tramos (no solo el
    // primero y el último) para no perder de vista un tramo intermedio con 2 trasbordos.
    const legSetters = [setSearchRouteRequest, setSecondSearchRouteRequest, setThirdSearchRouteRequest];
    suggestion.legs.forEach((leg, index) => {
      const isLastLeg = index === suggestion.legs.length - 1;
      legSetters[index]?.({ stops: buildLegTraceCoordinates(leg, isLastLeg) });
    });
    for (let index = suggestion.legs.length; index < legSetters.length; index += 1) {
      legSetters[index]?.(null);
    }
  }, [setSelectedPlace, setPassengerPoint, lockRoute, setActiveSuggestion, consumeGuestTrial, getPassengerOrigin, t]);

  const handleDestinationResolved = useCallback((payload: {
    place: SelectedPlace;
    suggestion: DestinationRouteSuggestion | null;
  }) => {
    if (payload.suggestion) {
      applyDestinationSuggestion(payload.place, payload.suggestion);
      // Alternativas: se recalculan aparte (el grafo está cacheado, es barato). No bloquea la UI.
      const origin = getPassengerOrigin();
      const destination: TransportCoordinate = { latitude: payload.place.latitude, longitude: payload.place.longitude };
      const currentSuggestion = payload.suggestion; // captura para narrowing en callbacks async
      void suggestRoutesForDestination(origin, destination)
        .then((suggestions) => {
          const valid = suggestions.filter(Boolean) as DestinationRouteSuggestion[];
          setAlternativeSuggestions(valid.length > 0 ? valid : [currentSuggestion]);
        })
        .catch(() => setAlternativeSuggestions([currentSuggestion]));
    } else {
      // Sin ruta: se limpia cualquier estado previo y se muestra el modal.
      setActiveSuggestion(null);
      setAlternativeSuggestions([]);
      setSearchRouteRequest(null);
      setSecondSearchRouteRequest(null);
      setThirdSearchRouteRequest(null);
      setSearchRouteOrigin(null);
      setSearchRouteDestination(null);
      setWalkingRouteCoordinates([]);
      setOriginWalkCoordinates([]);
      setFinalDestinationPlace(null);
      openNoRouteModal();
    }
  }, [applyDestinationSuggestion, getPassengerOrigin]);

  // Resuelve y aplica la ruta para un lugar (destino). Mismo pipeline que el buscador; se usa al
  // tocar el mapa o al recalcular cuando cambia el origen. Devuelve true si encontró ruta.
  const resolveAndApplyDestination = useCallback(async (place: SelectedPlace, originOverride?: TransportCoordinate): Promise<boolean> => {
    const origin = originOverride ?? getPassengerOrigin();
    const destination: TransportCoordinate = { latitude: place.latitude, longitude: place.longitude };

    try {
      const suggestions = await suggestRoutesForDestination(origin, destination);
      const suggestion = suggestions[0] ?? null;
      if (suggestion) {
        applyDestinationSuggestion(place, suggestion);
        setAlternativeSuggestions(suggestions);
        return true;
      }

      // Sin ruta que conecte: se muestra un modal y NO se modifica el mapa.
      // El mapa conserva su posición y cualquier ruta activa previa.
      openNoRouteModal();
      return false;
    } catch (error) {
      console.warn('[Map] No se pudo resolver la ruta para el destino.', error);
      openNoRouteModal();
      return false;
    }
  }, [getPassengerOrigin, applyDestinationSuggestion]);

  const handleRouteSelect = useCallback((route: RouteSearchResult) => {
    const built = buildRoutePointsFromStops(route.routeStops.map((routeStop) => ({
      id: routeStop.stop.id,
      name: routeStop.stop.name,
      lat: routeStop.stop.lat,
      lng: routeStop.stop.lng,
    })));

    // Una ruta directa: se muestra completa, fija y sin destino puntual ni caminata.
    lockRoute(route.route.id);
    setActiveSuggestion(null);
    setFinalDestinationPlace(null);
    setAlternativeSuggestions([]);
    setMapNotice(null);
    setSelectedPlace(null);
    setPassengerPoint(null);
    setSearchRouteOrigin(built.origin);
    setSearchRouteDestination(built.destination);
    setSearchRouteRequest({ stops: built.coordinates, encodedPolyline: route.route.polyline });
    setSecondSearchRouteRequest(null);
    setThirdSearchRouteRequest(null);
  }, [lockRoute, setSelectedPlace, setPassengerPoint]);

  const handleSearchStateChange = (state: 'hidden' | 'neutral' | 'expanded') => {
    setSearchState(state);
  };

  const handleSelectionTargetChange = useCallback((target: 'origin' | 'destination') => {
    setSelectionTarget(target);
  }, []);

  const centerOnUser = () => {
    if (location && mapRef.current) {
      mapRef.current.centerOnUser();
    }
  };

  const effectiveRouteCoordinates = searchRouteCoordinates.length > 0 ? searchRouteCoordinates : routeCoordinates;
  const effectiveRouteOrigin = searchRouteOrigin ?? routeOrigin;
  const baseRouteDestination = searchRouteDestination ?? routeDestination;

  // Trazado del bus tal como se dibuja. Regla central: los buses SOLO paran en paradas, así que el
  // trazo se ENGANCHA siempre hasta la parada de bajada que eligió el servicio
  // (`activeSuggestion.destinationStop`), proyectada sobre el trazado. Nunca se corta en un punto
  // suelto a mitad de vía. Desde esa parada arranca la caminata final hacia el destino real.
  // `applyDestinationSuggestion` traza hasta una parada más allá de la de bajada (`destIndex + 2`),
  // por lo que la proyección de la parada siempre cae dentro de `effectiveRouteCoordinates`.
  // Lógica pura y probada en `features/map/utils/__tests__/busTrace.test.ts`.
  // Sin trasbordo, el trazo se recorta en la parada de bajada del (único) tramo. Con trasbordo, cada
  // tramo intermedio se corta exactamente en su parada de trasbordo (no en el destino: ahí solo se
  // cambia de bus); la caminata final sale del ÚLTIMO tramo.
  const legCount = activeSuggestion?.legs.length ?? 0;
  const hasTransfer = legCount > 1;
  // Punto real de bajada en un viaje DIRECTO (sin trasbordo): si la ruta pasa cerca del destino sin
  // parada formal ahí, `alightPoint` (sobre el trazado) reemplaza a la parada lejana más cercana.
  // Solo aplica a viajes directos (`buildTransferCandidatesFromGraph` no calcula `alightPoint`).
  const finalAlightAnchor =
    legCount <= 1 && activeSuggestion?.alightPoint
      ? { lat: activeSuggestion.alightPoint.latitude, lng: activeSuggestion.alightPoint.longitude }
      : activeSuggestion?.destinationStop;
  const busTraceCoordinates = useMemo(
    () =>
      buildBusTrace(
        effectiveRouteCoordinates,
        passengerPoint,
        legCount > 1 ? activeSuggestion?.legs[0].destinationStop : finalAlightAnchor,
        MAX_ALIGHT_WALK_METERS
      ),
    [effectiveRouteCoordinates, passengerPoint, activeSuggestion, legCount, finalAlightAnchor]
  );

  // Segundo tramo de bus (1 o 2 trasbordos): desde la primera parada de trasbordo hasta la
  // siguiente bajada (final si hay 1 trasbordo, de trasbordo si hay 2).
  const busTraceCoordinates2 = useMemo(() => {
    if (legCount < 2) {
      return [] as MapCoordinate[];
    }
    return buildBusTrace(
      secondSearchRouteCoordinates,
      passengerPoint,
      legCount > 2 ? activeSuggestion?.legs[1].destinationStop : activeSuggestion?.destinationStop,
      MAX_ALIGHT_WALK_METERS
    );
  }, [legCount, secondSearchRouteCoordinates, passengerPoint, activeSuggestion]);

  // Tercer tramo de bus (solo con 2 trasbordos): desde la segunda parada de trasbordo hasta la
  // bajada final.
  const busTraceCoordinates3 = useMemo(() => {
    if (legCount < 3) {
      return [] as MapCoordinate[];
    }
    return buildBusTrace(
      thirdSearchRouteCoordinates,
      passengerPoint,
      activeSuggestion?.destinationStop,
      MAX_ALIGHT_WALK_METERS
    );
  }, [legCount, thirdSearchRouteCoordinates, passengerPoint, activeSuggestion]);

  // Trazo del ÚLTIMO tramo de bus del viaje, sea cual sea el número de trasbordos (0, 1 o 2).
  const lastBusTraceCoordinates =
    legCount > 2 ? busTraceCoordinates3 : legCount > 1 ? busTraceCoordinates2 : busTraceCoordinates;

  // El marcador de "bájate aquí" se ubica EXACTAMENTE en la parada de bajada real (la parada más
  // cercana al destino elegida por el servicio), no en el fin del trazo dibujado: ese punto es una
  // proyección sobre la carretera que puede quedar unos metros desviada de la parada, y el
  // indicador debe coincidir con la parada real para no confundir. El trazo del bus (línea) sigue
  // dibujándose hasta esa proyección; solo el MARCADOR usa la coordenada real de la parada.
  // Sin una sugerencia activa (p. ej. explorando una ruta manualmente) se usa el fin del trazo,
  // como antes.
  const effectiveRouteDestination = useMemo(() => {
    if (legCount <= 1 && activeSuggestion?.alightPoint) {
      return {
        latitude: activeSuggestion.alightPoint.latitude,
        longitude: activeSuggestion.alightPoint.longitude,
        address: baseRouteDestination?.address ?? t('map.markerAlightStop'),
      };
    }
    if (activeSuggestion?.destinationStop.lat != null && activeSuggestion?.destinationStop.lng != null) {
      return {
        latitude: Number(activeSuggestion.destinationStop.lat),
        longitude: Number(activeSuggestion.destinationStop.lng),
        address: baseRouteDestination?.address ?? activeSuggestion.destinationStop.name,
      };
    }
    if (passengerPoint && lastBusTraceCoordinates.length > 0) {
      const end = lastBusTraceCoordinates[lastBusTraceCoordinates.length - 1];
      return { latitude: end.latitude, longitude: end.longitude, address: baseRouteDestination?.address ?? '' };
    }
    return baseRouteDestination;
  }, [activeSuggestion, passengerPoint, lastBusTraceCoordinates, baseRouteDestination, legCount, t]);

  // Tramo a pie: desde donde TERMINA el trazo del bus (la parada de bajada) hasta el destino real.
  // Anclar la caminata al fin del trazo garantiza que arranque exactamente donde el bus deja al
  // pasajero, nunca en un punto suelto a mitad de ruta. Solo se dibuja si esa bajada no está ya
  // sobre el destino (fuera del radio de destino).
  useEffect(() => {
    let cancelled = false;

    if (!passengerPoint || lastBusTraceCoordinates.length < 1) {
      setWalkingRouteCoordinates([]);
      return;
    }

    const traceEnd = lastBusTraceCoordinates[lastBusTraceCoordinates.length - 1];
    const walkStart: TransportCoordinate = { latitude: traceEnd.latitude, longitude: traceEnd.longitude };

    // Distancia real ya calculada por el servicio entre la parada de bajada y el destino (sin
    // depender de la proyección del trazo vial, que puede quedar unos metros desviada de la parada
    // por cómo se dibuja la carretera). Si esa distancia real ya dice "al lado de la parada", se
    // confía en ella aunque el fin del trazo dibujado marque unos metros más por ese desfase.
    const knownStopDistance = activeSuggestion?.destinationStopDistanceMeters;

    // Si el bus deja al pasajero prácticamente sobre el destino, no hace falta caminar.
    if (
      haversineDistanceMeters(walkStart, passengerPoint) <= DESTINATION_RADIUS_METERS ||
      (typeof knownStopDistance === 'number' && knownStopDistance <= DESTINATION_RADIUS_METERS)
    ) {
      setWalkingRouteCoordinates([]);
      return;
    }

    const buildWalkingRoute = async () => {
      try {
        const walkingDirections = await getRoadDirections({
          origin: walkStart,
          destination: passengerPoint,
          profile: 'foot',
        });

        if (!cancelled) {
          setWalkingRouteCoordinates(decodePolyline(walkingDirections.polyline));
        }
      } catch (error) {
        console.warn('[Map] No se pudo construir la caminata. Usando línea directa.', error);
        if (!cancelled) {
          setWalkingRouteCoordinates([walkStart, passengerPoint]);
        }
      }
    };

    void buildWalkingRoute();

    return () => {
      cancelled = true;
    };
  }, [lastBusTraceCoordinates, passengerPoint, activeSuggestion]);

  // Caminatas de trasbordo (a pie, entre la bajada de un tramo y el abordaje del siguiente, cuando
  // las rutas no comparten la misma parada): hasta 2, una por trasbordo. Se llaman siempre (reglas
  // de hooks, cantidad fija); cuando el tramo no trae `transferWalkFromPreviousLeg` (trasbordo en la
  // misma parada, o no hay ese trasbordo), el resultado es un arreglo vacío.
  const [transferWalkCoordinates1, setTransferWalkCoordinates1] = useState<MapCoordinate[]>([]);
  const [transferWalkCoordinates2, setTransferWalkCoordinates2] = useState<MapCoordinate[]>([]);

  const buildTransferWalkEffect = useCallback(
    (setter: (coords: MapCoordinate[]) => void, walk: { fromStop: { lat: number | null; lng: number | null }; toStop: { lat: number | null; lng: number | null } } | null | undefined) => {
      let cancelled = false;
      if (!walk || walk.fromStop.lat === null || walk.fromStop.lng === null || walk.toStop.lat === null || walk.toStop.lng === null) {
        setter([]);
        return () => {
          cancelled = true;
        };
      }
      const start: TransportCoordinate = { latitude: Number(walk.fromStop.lat), longitude: Number(walk.fromStop.lng) };
      const end: TransportCoordinate = { latitude: Number(walk.toStop.lat), longitude: Number(walk.toStop.lng) };
      void (async () => {
        try {
          const walkDirections = await getRoadDirections({ origin: start, destination: end, profile: 'foot' });
          if (!cancelled) {
            setter(decodePolyline(walkDirections.polyline));
          }
        } catch (error) {
          console.warn('[Map] No se pudo trazar la caminata de trasbordo. Usando línea directa.', error);
          if (!cancelled) {
            setter([start, end]);
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    },
    []
  );

  useEffect(
    () => buildTransferWalkEffect(setTransferWalkCoordinates1, activeSuggestion?.legs[1]?.transferWalkFromPreviousLeg),
    [activeSuggestion, buildTransferWalkEffect]
  );
  useEffect(
    () => buildTransferWalkEffect(setTransferWalkCoordinates2, activeSuggestion?.legs[2]?.transferWalkFromPreviousLeg),
    [activeSuggestion, buildTransferWalkEffect]
  );

  // Tramo 1 (a pie): desde la ubicación actual del pasajero hasta la parada donde aborda el bus.
  // Solo aplica cuando hay un destino buscado con una parada de abordaje sugerida.
  // Usa la nueva lógica de routePlanning para verificar si la caminata es necesaria.
  useEffect(() => {
    let cancelled = false;

    const boardingStopPoint = searchRouteOrigin;
    if (!location || !boardingStopPoint || !passengerPoint) {
      setOriginWalkCoordinates([]);
      return;
    }

    const start: TransportCoordinate = { latitude: location.coords.latitude, longitude: location.coords.longitude };
    const boarding: TransportCoordinate = { latitude: boardingStopPoint.latitude, longitude: boardingStopPoint.longitude };

    // Usar la nueva función de routePlanning para verificar si el usuario ya está en la parada
    const userAtStop = isUserAtStop(start, boarding, SAME_STREET_RADIUS_METERS);
    if (userAtStop) {
      setOriginWalkCoordinates([]);
      return;
    }

    // Verificar que la parada esté en dirección al destino
    const stopInDirection = !activeSuggestion || (
      activeSuggestion.originStop.lat !== null &&
      activeSuggestion.originStop.lng !== null
    );

    if (!stopInDirection) {
      setOriginWalkCoordinates([]);
      return;
    }

    const buildOriginWalk = async () => {
      try {
        const walk = await getRoadDirections({ origin: start, destination: boarding, profile: 'foot' });
        if (!cancelled) {
          setOriginWalkCoordinates(decodePolyline(walk.polyline));
        }
      } catch (error) {
        console.warn('[Map] No se pudo trazar la caminata al abordaje. Usando línea directa.', error);
        if (!cancelled) {
          setOriginWalkCoordinates([start, boarding]);
        }
      }
    };

    void buildOriginWalk();

    return () => {
      cancelled = true;
    };
  }, [location, searchRouteOrigin, passengerPoint, activeSuggestion]);

  // Números de orden en el centro de cada tramo trazado: caminata → bus → caminata final.
  // Se numeran solo cuando hay un viaje a un destino (parada de abordaje + destino puntual).
  const legLabels = useMemo(() => {
    const labels: Array<{ latitude: number; longitude: number; order: number }> = [];
    if (!passengerPoint || !searchRouteOrigin) {
      return labels;
    }

    let order = 1;
    const addLeg = (coordinates: MapCoordinate[]) => {
      if (coordinates.length < 2) {
        return;
      }
      const midpoint = polylineMidpoint(coordinates);
      if (midpoint) {
        labels.push({ latitude: midpoint.latitude, longitude: midpoint.longitude, order });
        order += 1;
      }
    };

    addLeg(originWalkCoordinates); // caminata al abordaje
    addLeg(busTraceCoordinates); // recorrido en el primer (o único) bus
    addLeg(transferWalkCoordinates1); // caminata del primer trasbordo, si no es en la misma parada
    addLeg(busTraceCoordinates2); // recorrido en el segundo bus, si hay 1 o 2 trasbordos
    addLeg(transferWalkCoordinates2); // caminata del segundo trasbordo, si no es en la misma parada
    addLeg(busTraceCoordinates3); // recorrido en el tercer bus, solo si hay 2 trasbordos
    addLeg(walkingRouteCoordinates); // caminata final al destino

    return labels;
  }, [
    originWalkCoordinates,
    busTraceCoordinates,
    transferWalkCoordinates1,
    busTraceCoordinates2,
    transferWalkCoordinates2,
    busTraceCoordinates3,
    walkingRouteCoordinates,
    passengerPoint,
    searchRouteOrigin,
  ]);

  // Identifica el viaje seleccionado actualmente (sugerencia de destino o ruta elegida a mano): al
  // cambiar, se reinicia el dibujado animado del trazado desde cero. No se recalcula por cada
  // resolución async de un tramo (OSRM), solo cuando el usuario elige otro viaje.
  const routeTripKey = useMemo(() => {
    if (activeSuggestion) {
      return `sugg:${activeSuggestion.route.id}:${activeSuggestion.destinationStop.id}:${finalDestinationPlace?.place_id ?? ''}`;
    }
    if (searchRouteRequest) {
      return `route:${activeRouteName ?? ''}:${searchRouteOrigin?.latitude ?? ''},${searchRouteOrigin?.longitude ?? ''}`;
    }
    return null;
  }, [activeSuggestion, finalDestinationPlace, searchRouteRequest, activeRouteName, searchRouteOrigin]);

  // Tramos del viaje en orden de recorrido: se anima el dibujado tramo por tramo (~700ms c/u).
  const tripSegments = useMemo<AnimatedRouteSegmentInput[]>(
    () => [
      { id: 'originWalk', coordinates: originWalkCoordinates },
      { id: 'bus1', coordinates: busTraceCoordinates },
      { id: 'transferWalk1', coordinates: transferWalkCoordinates1 },
      { id: 'bus2', coordinates: busTraceCoordinates2 },
      { id: 'transferWalk2', coordinates: transferWalkCoordinates2 },
      { id: 'bus3', coordinates: busTraceCoordinates3 },
      { id: 'finalWalk', coordinates: walkingRouteCoordinates },
    ],
    [
      originWalkCoordinates,
      busTraceCoordinates,
      transferWalkCoordinates1,
      busTraceCoordinates2,
      transferWalkCoordinates2,
      busTraceCoordinates3,
      walkingRouteCoordinates,
    ]
  );

  const routeAnimation = useAnimatedRouteDrawing(routeTripKey, tripSegments);

  // Mientras la animación está en curso se muestra el recorte progresivo de cada tramo; fuera de
  // ella (viaje recién completado, o sin viaje activo) se muestra el tramo completo, como antes.
  const pickAnimated = useCallback(
    (id: string, full: MapCoordinate[]) => {
      if (!routeTripKey || !routeAnimation.isAnimating) {
        return full;
      }
      return routeAnimation.visibleById[id] ?? [];
    },
    [routeTripKey, routeAnimation]
  );

  const animatedOriginWalkCoordinates = useMemo(
    () => pickAnimated('originWalk', originWalkCoordinates),
    [pickAnimated, originWalkCoordinates]
  );
  const animatedBusTraceCoordinates = useMemo(
    () => pickAnimated('bus1', busTraceCoordinates),
    [pickAnimated, busTraceCoordinates]
  );
  const animatedTransferWalkCoordinates1 = useMemo(
    () => pickAnimated('transferWalk1', transferWalkCoordinates1),
    [pickAnimated, transferWalkCoordinates1]
  );
  const animatedBusTraceCoordinates2 = useMemo(
    () => pickAnimated('bus2', busTraceCoordinates2),
    [pickAnimated, busTraceCoordinates2]
  );
  const animatedTransferWalkCoordinates2 = useMemo(
    () => pickAnimated('transferWalk2', transferWalkCoordinates2),
    [pickAnimated, transferWalkCoordinates2]
  );
  const animatedBusTraceCoordinates3 = useMemo(
    () => pickAnimated('bus3', busTraceCoordinates3),
    [pickAnimated, busTraceCoordinates3]
  );
  const animatedWalkingRouteCoordinates = useMemo(
    () => pickAnimated('finalWalk', walkingRouteCoordinates),
    [pickAnimated, walkingRouteCoordinates]
  );
  const animatedTransferWalkCoordinatesForMap = useMemo(
    () => [animatedTransferWalkCoordinates1, animatedTransferWalkCoordinates2],
    [animatedTransferWalkCoordinates1, animatedTransferWalkCoordinates2]
  );

  // Coordenadas COMPLETAS de todos los tramos del viaje (sin recortar por la animación), para el
  // cálculo de bounds/zoom: así el encuadre no vibra mientras el trazo se dibuja progresivamente.
  const routeBoundsCoordinates = useMemo(
    () => [
      ...originWalkCoordinates,
      ...busTraceCoordinates,
      ...transferWalkCoordinates1,
      ...busTraceCoordinates2,
      ...transferWalkCoordinates2,
      ...busTraceCoordinates3,
      ...walkingRouteCoordinates,
    ],
    [
      originWalkCoordinates,
      busTraceCoordinates,
      transferWalkCoordinates1,
      busTraceCoordinates2,
      transferWalkCoordinates2,
      busTraceCoordinates3,
      walkingRouteCoordinates,
    ]
  );

  // Indicadores de inicio/fin de cada tramo (mismo estilo que el marcador "bájate aquí"), con el
  // color PROPIO de ese tramo: cada tramo se distingue de un vistazo, no solo por la polyline sino
  // también por sus dos extremos. Se usan las coordenadas COMPLETAS (no las animadas): igual que
  // `legLabels`, deben verse en su posición final aunque el dibujado progresivo del trazo aún esté
  // en curso.
  const tripSegmentMarkers = useMemo(() => {
    const segmentConfigs: Array<{ id: keyof typeof TRIP_SEGMENT_COLORS; coordinates: MapCoordinate[] }> = [
      { id: 'originWalk', coordinates: originWalkCoordinates },
      { id: 'bus1', coordinates: busTraceCoordinates },
      { id: 'transferWalk1', coordinates: transferWalkCoordinates1 },
      { id: 'bus2', coordinates: busTraceCoordinates2 },
      { id: 'transferWalk2', coordinates: transferWalkCoordinates2 },
      { id: 'bus3', coordinates: busTraceCoordinates3 },
      { id: 'finalWalk', coordinates: walkingRouteCoordinates },
    ];
    return segmentConfigs
      .filter((segment) => segment.coordinates.length >= 2)
      .map((segment) => ({
        id: segment.id,
        color: TRIP_SEGMENT_COLORS[segment.id],
        start: segment.coordinates[0],
        end: segment.coordinates[segment.coordinates.length - 1],
      }));
  }, [
    originWalkCoordinates,
    busTraceCoordinates,
    transferWalkCoordinates1,
    busTraceCoordinates2,
    transferWalkCoordinates2,
    busTraceCoordinates3,
    walkingRouteCoordinates,
  ]);

  const handleMapClick = useCallback((coordinate: { latitude: number; longitude: number }) => {
    // Modo 1 (origen = GPS): los taps en el mapa se ignoran por diseño.
    if (selectionTarget !== 'origin') {
      return;
    }
    // Modo 2 requiere que ya haya un destino fijado antes de elegir el origen en el mapa.
    if (!finalDestinationPlace) {
      return;
    }

    const destination = finalDestinationPlace;
    const point = { latitude: coordinate.latitude, longitude: coordinate.longitude };
    // Marcador inmediato del origen; la dirección legible se resuelve en segundo plano.
    setManualOrigin(point);

    void (async () => {
      let label = t('map.markerManualOrigin');
      try {
        const resolvedPlace = await reversePlaceLookup(coordinate);
        if (resolvedPlace?.structured_formatting?.main_text) {
          label = resolvedPlace.structured_formatting.main_text;
        }
      } catch {
        // Se conserva la etiqueta genérica si falla el reverse-geocoding.
      }

      setOriginLabel(label);
      // Recalcula la ruta/parada de abordaje/ETA desde el origen tocado hacia el destino fijado.
      await resolveAndApplyDestination(destination, point);
    })();
  }, [selectionTarget, finalDestinationPlace, resolveAndApplyDestination]);

  // Al navegar manualmente entre rutas se descarta el trazado del buscador para ver la ruta elegida.
  const clearSearchTrace = useCallback(() => {
    setSearchRouteRequest(null);
    setSecondSearchRouteRequest(null);
    setThirdSearchRouteRequest(null);
    setSearchRouteOrigin(null);
    setSearchRouteDestination(null);
    setActiveSuggestion(null);
    setFinalDestinationPlace(null);
    setAlternativeSuggestions([]);
    setMapNotice(null);
    setManualOrigin(null);
    setOriginLabel(null);
    setSelectedPlace(null);
    setPassengerPoint(null);
  }, [setSelectedPlace, setPassengerPoint, setActiveSuggestion]);

  const handleMapInteractionStart = useCallback(() => setIsMapInteracting(true), []);
  const handleMapInteractionEnd = useCallback(() => setIsMapInteracting(false), []);

  // Selección de una ruta alternativa desde la tarjeta de ETA: reaplica el mismo pipeline con
  // esa sugerencia y el destino actual.
  const handleSelectAlternative = useCallback((routeId: string) => {
    const suggestion = alternativeSuggestions.find((candidate) => candidate.route.id === routeId);
    if (suggestion && finalDestinationPlace) {
      applyDestinationSuggestion(finalDestinationPlace, suggestion);
    }
  }, [alternativeSuggestions, finalDestinationPlace, applyDestinationSuggestion]);

  // --- Posiciones calculadas para elementos flotantes ---
  // Márgenes responsivos desde los bordes de la pantalla.
  const edgeMargin = getEdgeMargin(isDesktop, isTablet, isSmallPhone);
  // Tamaño del botón de cierre (zona top-left).
  const closeButtonSize = getControlButtonSize(isDesktop, isTablet, isSmallPhone);
  // Offset vertical seguro: respeta safe area (notch/gesture bar) + margen base.
  const safeTopOffset = Math.max(edgeMargin, insets.top) + (isLandscape ? 8 : isDesktop ? 12 : 10);
  // Gap entre elementos apilados (zona top-left).
  const ELEMENT_GAP = 8;

  return (
    <ScreenShell backgroundColor={colors.gray100} contentStyle={{ flex: 1 }}>
      <View style={styles.mapContainer}>
        <OpenFreeMapView
          ref={mapRef}
          initialCenter={{ latitude: region.latitude, longitude: region.longitude }}
          location={
            location
              ? { latitude: location.coords.latitude, longitude: location.coords.longitude }
              : null
          }
              routeCoordinates={animatedBusTraceCoordinates}
              etaCoordinates={animatedWalkingRouteCoordinates}
              transferRouteCoordinates={animatedBusTraceCoordinates2}
              secondTransferRouteCoordinates={animatedBusTraceCoordinates3}
              originWalkCoordinates={animatedOriginWalkCoordinates}
              transferWalkCoordinates={animatedTransferWalkCoordinatesForMap}
              legLabels={legLabels}
              tripSegmentMarkers={tripSegmentMarkers}
              boundsCoordinates={routeBoundsCoordinates}
          stops={activeRouteStops}
          alightStopId={legCount <= 1 && activeSuggestion?.alightPoint ? null : activeSuggestion?.destinationStop.id ?? null}
          selectedPlace={selectedPlace}
              routeOrigin={effectiveRouteOrigin}
              routeDestination={effectiveRouteDestination}
              routeDestinationLabel={activeSuggestion ? t('map.markerAlightStop') : null}
              manualOrigin={manualOrigin}
          passengerPoint={passengerPoint}
          onRegionChange={setRegion}
              onMapClick={handleMapClick}
              onInteractionStart={handleMapInteractionStart}
              onInteractionEnd={handleMapInteractionEnd}
              enablePolylineHitArea
              onPolylineTap={handleMapClick}
        />

        {/* Overlay de cierre (modo híbrido) — zona top-left */}
        {onClose && overlayState.areOverlaysVisible ? (
          <MapOverlayContainer zone="top-left" topOffset={safeTopOffset} style={{ left: edgeMargin }}>
            <MapControlButton
              iconName="close"
              iconColor={colors.gray800}
              iconSize={isSmallPhone ? 20 : 22}
              backgroundColor={colors.white}
              onPress={onClose}
              accessibilityLabel={t('map.closeMap')}
              style={{ borderColor: `${colors.primary}18` }}
            />
          </MapOverlayContainer>
        ) : null}

        {/* Badge de usos restantes — zona top-left, debajo del botón de cierre */}
        {typeof guestUsageRemaining === 'number' && guestUsageRemaining > 0 && overlayState.areOverlaysVisible ? (
          <MapOverlayContainer
            zone="top-left"
            topOffset={onClose ? safeTopOffset + closeButtonSize + 8 : safeTopOffset}
            style={{ left: edgeMargin }}
          >
            <MapBadge
              backgroundColor={`${colors.accent}15`}
              borderColor={`${colors.accent}30`}
            >
              <Ionicons name="flash-outline" size={14} color={colors.accent} />
              <Text style={[styles.guestUsageText, { color: colors.gray700 }]}>
                {guestUsageRemaining} {t('auth.guestTrialRemainingSuffix')}
              </Text>
            </MapBadge>
          </MapOverlayContainer>
        ) : null}

        {/* Banner de aviso — zona top-left, debajo del badge de usos */}
        {mapNotice && overlayState.areOverlaysVisible ? (
          <MapOverlayContainer
            zone="top-left"
            topOffset={(onClose ? safeTopOffset + closeButtonSize + 8 : safeTopOffset) +
                     (typeof guestUsageRemaining === 'number' && guestUsageRemaining > 0 ? 44 : 0)}
            style={{ left: edgeMargin }}
          >
            <MapFloatingPanel
              padding={10}
              backgroundColor={colors.white}
              borderColor={`${colors.primary}22`}
              maxWidth={300}
            >
              <Text style={[styles.noticeText, { color: colors.gray800 }]} numberOfLines={2}>
                {mapNotice}
              </Text>
            </MapFloatingPanel>
          </MapOverlayContainer>
        ) : null}

        <MapControlsPanel
          colors={colors}
          activeRouteName={activeRouteName}
          location={location}
          onCenterUser={centerOnUser}
          demoMode={DEMO_MODE}
          overlaysVisible={overlayState.areOverlaysVisible}
        />

        <MapEtaCard
          colors={colors}
          selectedBusId={selectedBusId}
          hasStopLocation={Boolean(etaStopLocation)}
          etaLoading={etaLoading}
          etaError={etaError}
          overlaysVisible={overlayState.areOverlaysVisible}
          eta={
            eta
              ? {
                  durationText: eta.durationText,
                  durationSeconds: eta.durationSeconds,
                  freeFlowDurationSeconds: eta.freeFlowDurationSeconds,
                  trafficFactor: eta.trafficFactor,
                  anchorMs: eta.anchorMs,
                  source: eta.source,
                }
              : null
          }
          lastUpdatedAt={lastUpdatedAt}
          isStale={isStale}
          usageMessage={etaError && etaError.includes('usos') ? etaError : null}
          routeName={activeRouteName}
          onRetry={refetchEta}
          boardingStopName={activeSuggestion?.originStop.name ?? null}
          alightStopName={
            legCount <= 1 && activeSuggestion?.alightPoint
              ? t('map.markerAlightStop')
              : activeSuggestion?.destinationStop.name ?? null
          }
          tripApproxDurationText={
            activeSuggestion ? formatDuration(activeSuggestion.approxDurationSeconds) : null
          }
          noBusesActive={noBusesActive}
          busPassedStop={busApproaching === false}
          alternatives={alternativeSuggestions
            .filter((candidate) => candidate.route.id !== activeSuggestion?.route.id)
            .map((candidate) => ({
              id: candidate.route.id,
              routeName: candidate.route.name,
              approxDurationText: formatDuration(candidate.approxDurationSeconds),
              selected: false,
            }))}
          onSelectAlternative={handleSelectAlternative}
        />
      </View>

      <NoRouteModal visible={noRouteModalVisible} onDismiss={() => {
        clearSearchTrace();
        setNoRouteResetKey((k) => k + 1);
        closeNoRouteModal();
      }} />

      <OpenSourcePlacesSearch
        onPlaceSelect={handlePlaceSelect}
        onRouteSelect={handleRouteSelect}
        onDestinationResolved={handleDestinationResolved}
        selectionTarget={selectionTarget}
        onSelectionTargetChange={handleSelectionTargetChange}
        placeholder={t('map.whereTo')}
        countryCode="PA"
        location={location ? `${location.coords.latitude},${location.coords.longitude}` : `${defaultCoordinates.latitude},${defaultCoordinates.longitude}`}
        radius={50000}
        onSearchStateChange={handleSearchStateChange}
        mapInteracting={isMapInteracting}
        originLabel={originLabel}
        hasDestination={Boolean(finalDestinationPlace)}
        onClearSelection={clearSearchTrace}
        resetKey={noRouteResetKey}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
  },
  noticeText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  guestUsageText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
