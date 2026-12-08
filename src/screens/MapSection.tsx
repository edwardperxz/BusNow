import { showAlert } from '../services/appAlert';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, View, StyleSheet, Text, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';

import { useSearch } from '../context/SearchContext';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { getDeviceId } from '../utils/deviceId';
import { DEMO_MODE } from '../demo/demoConfig';
import { useDynamicETA } from '../hooks/useDynamicETA';
import { useAppTheme } from '../hooks/useAppTheme';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { useMapOverlayState } from '../hooks/useMapOverlayState';
import MapControlsPanel from '../features/map/components/MapControlsPanel';
import { useMapScreenState } from '../features/map/hooks/useMapScreenState';
import { SelectedPlace } from '../features/map/types';
import { encodePolyline } from '../utils/polyline';
import OpenFreeMapView from '../features/map/components/OpenFreeMapView';
import type {
  OpenFreeMapHandle,
  TripMapSegment,
  TripSegmentCallout,
} from '../features/map/components/OpenFreeMapView.types';
import ScreenShell from '../components/layout/ScreenShell';
import { SkeletonList } from '../components/ui/Skeletons';
import OpenSourcePlacesSearch from '../features/map/components/OpenSourcePlacesSearch';
import { MapCoordinate, RoutePoint } from '../features/map/types';
import { RouteSearchResult, DestinationRouteSuggestion, suggestRoutesForDestination, TransportCoordinate } from '../services/supabaseTransport';
import { reversePlaceLookup } from '../services/mapProviders';
import {
  formatDuration,
  isRenderableCoordinate,
  nearestPointOnPolyline,
  polylineMidpoint,
} from '../utils/geo';
import { countStopsBetween } from '../features/map/utils/selectBus';
import { useRoadRouteCoordinates } from '../features/map/hooks/useRoadRouteCoordinates';
import { useAnimatedRouteDrawing, AnimatedRouteSegmentInput } from '../features/map/hooks/useAnimatedRouteDrawing';
import { buildTripPlan } from '../features/map/trip/buildTripPlan';
import { useTripPlanGeometry } from '../features/map/trip/useTripPlanGeometry';
import { alightFocus, boardingFocus } from '../features/map/trip/tripFocus';
import { STATIC_BUS_ID_PREFIX } from '../features/map/constants';
import { isBusLeg } from '../features/map/trip/types';
import type { TripPlan } from '../features/map/trip/types';
import { getWalkSegmentColor } from '../features/map/utils/segmentColors';
import {
  buildMapSegments,
  EMPTY_SEGMENTS,
  EMPTY_COORDINATES,
} from '../features/map/utils/buildMapSegments';
import { buildTripLegViews, buildTripSummaryView } from '../features/map/trip/tripLegLabels';
import { DEMO_DESTINATION, DEMO_START } from '../demo/embed';
import TripSheetCard from '../features/map/components/TripSheetCard';
import { useTripTimetable } from '../features/map/trip/useTripTimetable';
import NoRouteModal from '../components/NoRouteModal';
import { getEdgeMargin, getControlButtonSize, ELEMENT_GAP, MAP_BADGE_HEIGHT } from '../theme/mapOverlayStyles';
import { computeMapOverlayLayout } from '../features/map/utils/mapOverlayLayout';
import type { SearchSheetPublicState } from '../components/searchSheetMetrics';
import {
  MapBadge,
  MapControlButton,
  MapOverlayContainer,
} from '../components/map/MapOverlay';
import { isStopInDirection } from '../services/routePlanning';
import MapIncidentsChip from '../features/incidents/components/MapIncidentsChip';
import { useActiveIncidents } from '../features/incidents/hooks/useActiveIncidents';
import { getMappableIncidents } from '../features/incidents/utils/incidents';
import ArrivalAlertControl, { useArrivalAlert } from '../features/arrivalAlert/ArrivalAlertControl';
import { arrivalAlertKey } from '../features/arrivalAlert/arrivalAlert';

/** Respiro para que se vea el recorrido completo antes de acercarse a la parada. */
const LIVE_FOCUS_DELAY_MS = 2500;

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
export default function MapSection({ onClose }: MapSectionProps) {
  const { colors } = useAppTheme();
  const { t, theme } = useSettings();
  const { height: windowHeight, isSmallPhone, isTablet, isDesktop, isLandscape } = useResponsiveLayout();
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
    unlockRoute,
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
    locationDenied,
    canAskLocation,
    retryLocation,
  } = useMapScreenState();
  const {
    incidents,
    failed: incidentsFailed,
    refetch: refetchIncidents,
  } = useActiveIncidents();
  const mapIncidents = useMemo(
    () =>
      getMappableIncidents(incidents).map((incident) => ({
        id: incident.id,
        latitude: Number(incident.lat),
        longitude: Number(incident.lng),
        title: t(`incidents.types.${incident.type}`),
        description: incident.description ?? undefined,
      })),
    [incidents, t]
  );
  const [searchRouteOrigin, setSearchRouteOrigin] = useState<RoutePoint | null>(null);
  const [searchRouteDestination, setSearchRouteDestination] = useState<RoutePoint | null>(null);
  const [selectionTarget, setSelectionTarget] = useState<'origin' | 'destination'>('destination');
  const [manualOrigin, setManualOrigin] = useState<{ latitude: number; longitude: number } | null>(null);
  // Trazado de UNA ruta completa en el modo exploración (el usuario elige una ruta, sin destino).
  // Los tramos de un viaje puerta a puerta NO pasan por aquí: los resuelve `useTripPlanGeometry`.
  const [searchRouteRequest, setSearchRouteRequest] = useState<{ stops: MapCoordinate[]; encodedPolyline?: string | null } | null>(null);
  // Ruta que se está explorando (sin destino): tiene su propia tarjeta en lugar del buscador.
  const [exploredRoute, setExploredRoute] = useState<RouteSearchResult | null>(null);
  // Tramo del viaje seleccionado (desde el mapa o desde el itinerario); `null` = ninguno.
  const [selectedLegId, setSelectedLegId] = useState<string | null>(null);
  // Burbuja de tiempo/distancia anclada al punto del trazado que el usuario tocó; `null` = oculta.
  const [segmentCallout, setSegmentCallout] = useState<TripSegmentCallout | null>(null);
  // Estado del bottom sheet del buscador: sube y baja, así que los overlays del mapa se apoyan
  // sobre su altura visible en lugar de sobre el borde inferior de la pantalla.
  const [searchSheetState, setSearchSheetState] = useState<SearchSheetPublicState>('neutral');
  // Alto REAL (medido con onLayout) de la columna de controles.
  const [controlsHeight, setControlsHeight] = useState(0);
  // Alto REAL del área de mapa. No es el de la ventana: `ScreenShell` monta un `SafeAreaView`, que
  // en iOS descuenta el notch y la barra de gestos (~93 px en un iPhone). Los overlays se posicionan
  // dentro de ese contenedor, así que repartir la ventana entera hacía que el itinerario —anclado
  // abajo— subiera casi cien píxeles de más y se pintara encima de la tarjeta de ETA.
  const [mapAreaHeight, setMapAreaHeight] = useState(0);
  const handleMapAreaLayout = useCallback((event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setMapAreaHeight((current) => (current === height ? current : height));
  }, []);
  const handleControlsHeightChange = useCallback((height: number) => {
    setControlsHeight((current) => (current === height ? current : height));
  }, []);
  // Tarjeta de viaje desplegada (línea de tiempo) o colapsada (solo la cabecera con el ETA).
  // Arranca COLAPSADA a propósito: desplegada ocupa media pantalla y tapa justo el trazado que el
  // usuario acaba de pedir. Colapsada deja a la vista el dato que importa (cuándo llega el bus) y
  // el mapa entero; quien quiera el paso a paso abre la lista con el propio botón de la tarjeta.
  const [itineraryExpanded, setItineraryExpanded] = useState(false);
  // Último destino final resuelto: permite recalcular la ruta cuando cambia el origen.
  const [finalDestinationPlace, setFinalDestinationPlace] = useState<SelectedPlace | null>(null);
  // Dirección del punto tocado como origen (Modo 2): se muestra en el subtítulo del buscador.
  const [originLabel, setOriginLabel] = useState<string | null>(null);
  // Rutas alternativas (mejor primero) para el destino actual; se listan en la tarjeta de viaje.
  const [alternativeSuggestions, setAlternativeSuggestions] = useState<DestinationRouteSuggestion[]>([]);
  // El usuario está arrastrando el mapa: colapsa el buscador (auto-hide estilo Waze).
  const [isMapInteracting, setIsMapInteracting] = useState(false);
  // Modal de aviso cuando no hay ruta de bus al destino seleccionado.
  const [noRouteModalVisible, setNoRouteModalVisible] = useState(false);
  // Origen CONGELADO con el que se calculó el viaje activo. El GPS actualiza `location` cada pocos
  // segundos; si el itinerario se derivara de él en vivo, cada tick reconstruiría el plan, relanzaría
  // el trazado y reiniciaría la animación — el mapa no dejaría de moverse. El viaje se recalcula solo
  // cuando el usuario pide otro destino o fija otro origen.
  const [tripOrigin, setTripOrigin] = useState<MapCoordinate | null>(null);

  const openNoRouteModal = useCallback(() => {
    setNoRouteModalVisible(true);
    overlayState.openModal('noRoute');
  }, [overlayState]);

  const closeNoRouteModal = useCallback(() => {
    setNoRouteModalVisible(false);
    overlayState.closeModal('noRoute');
  }, [overlayState]);
  // Contador para disparar el reset del buscador al cerrar el modal.
  const [noRouteResetKey, setNoRouteResetKey] = useState(0);
  /** Hay una resolución de destino en curso (geocodificación + búsqueda de rutas). */
  const [resolvingDestination, setResolvingDestination] = useState(false);
  /** Avisos que solo tienen sentido la primera vez; evitan repetirse en cada toque o recálculo. */
  const warnedDestinationFirstRef = useRef(false);
  const warnedOppositeStopRef = useRef<string | null>(null);

  useEffect(() => {
    void getDeviceId().then(setDeviceId);
  }, []);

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

  // --- Itinerario puerta a puerta -------------------------------------------------------------
  // Modelo ÚNICO del viaje: caminata al abordaje → bus(es) con sus caminatas de trasbordo →
  // caminata al destino. De aquí salen el trazado, el encuadre, la numeración y el panel.
  const tripPlan = useMemo<TripPlan | null>(() => {
    if (!activeSuggestion || !finalDestinationPlace || !tripOrigin) {
      return null;
    }
    return buildTripPlan({
      suggestion: activeSuggestion,
      origin: tripOrigin,
      destination: {
        latitude: Number(finalDestinationPlace.latitude),
        longitude: Number(finalDestinationPlace.longitude),
      },
      labels: {
        origin: location || manualOrigin ? t('map.currentLocationShort') : t('map.defaultOriginName'),
        destination: finalDestinationPlace.structured_formatting.main_text,
        alightPoint: t('map.markerAlightStop'),
      },
    });
  }, [activeSuggestion, finalDestinationPlace, tripOrigin, t, Boolean(location || manualOrigin)]);

  const tripGeometry = useTripPlanGeometry(tripPlan);

  // Tramos en orden de recorrido para el dibujado progresivo (~700 ms por tramo).
  const animatedSegmentInputs = useMemo<AnimatedRouteSegmentInput[]>(
    () =>
      (tripPlan?.legs ?? []).map((leg) => ({
        id: leg.id,
        coordinates: tripGeometry[leg.id]?.coordinates ?? [],
      })),
    [tripPlan, tripGeometry]
  );

  const routeAnimation = useAnimatedRouteDrawing(tripPlan?.id ?? null, animatedSegmentInputs);

  const walkSegmentColor = getWalkSegmentColor();

  // Último resultado, para reutilizar por identidad los tramos que no se han movido en este paso.
  const previousSegmentsRef = useRef<TripMapSegment[]>(EMPTY_SEGMENTS);
  const tripSegments = useMemo(() => {
    const next = buildMapSegments({
      plan: tripPlan,
      geometry: tripGeometry,
      visibleById: routeAnimation.visibleById,
      isAnimating: routeAnimation.isAnimating,
      walkColor: walkSegmentColor,
      previous: previousSegmentsRef.current,
    });
    previousSegmentsRef.current = next;
    return next;
  }, [tripPlan, tripGeometry, routeAnimation.visibleById, routeAnimation.isAnimating, walkSegmentColor]);

  // Coordenadas COMPLETAS del viaje (sin recortar por la animación): el encuadre no debe vibrar
  // mientras el trazo se dibuja tramo por tramo. Se derivan del plan y de la geometría, NO de
  // `tripSegments`: así este array no se rehace en cada paso del dibujado (era un flatMap de miles
  // de puntos por frame, y además re-disparaba el `fitToCoordinates` del mapa una y otra vez).
  //
  // Además se entregan solo las DOS esquinas del rectángulo que envuelve el viaje, no los miles de
  // puntos: para encuadrar basta con los extremos, y copiar el trazado entero solo para calcularlos
  // costaba una tarea larga (~70 ms) justo cuando el mapa empieza a moverse.
  const tripBoundsCoordinates = useMemo(() => {
    if (!tripPlan) {
      return EMPTY_COORDINATES;
    }
    let minLat = Number.POSITIVE_INFINITY;
    let minLng = Number.POSITIVE_INFINITY;
    let maxLat = Number.NEGATIVE_INFINITY;
    let maxLng = Number.NEGATIVE_INFINITY;

    tripPlan.legs.forEach((leg) => {
      const coordinates = tripGeometry[leg.id]?.coordinates;
      if (!coordinates || coordinates.length < 2) {
        return;
      }
      coordinates.forEach((point) => {
        // Cada punto se valida ANTES de entrar en la caja. `Number.isFinite` sobre el resultado no
        // basta y es justo lo que fallaba: una longitud corrupta como `-8242429299521820` (paradas
        // de la BD sin el punto decimal) es finita, así que se colaba como esquina. Al descartarla
        // después el saneado del mapa, el encuadre se quedaba con UNA sola esquina y `fitToCoordinates`
        // recibía un rectángulo de área cero con 300 px de margen: ahí es donde el mapa nativo se cae,
        // con la cámara ya en movimiento. Ver `isRenderableCoordinate` en utils/geo.
        if (!isRenderableCoordinate(point)) {
          return;
        }
        if (point.latitude < minLat) minLat = point.latitude;
        if (point.latitude > maxLat) maxLat = point.latitude;
        if (point.longitude < minLng) minLng = point.longitude;
        if (point.longitude > maxLng) maxLng = point.longitude;
      });
    });

    if (!Number.isFinite(minLat) || !Number.isFinite(minLng)) {
      return EMPTY_COORDINATES;
    }
    return [
      { latitude: minLat, longitude: minLng },
      { latitude: maxLat, longitude: maxLng },
    ];
  }, [tripPlan, tripGeometry]);

  // Filas del itinerario y resumen de cabecera, con los textos ya traducidos.
  const tripLegViews = useMemo(
    () =>
      tripPlan
        ? buildTripLegViews({ plan: tripPlan, geometry: tripGeometry, t, walkColor: walkSegmentColor })
        : [],
    [tripPlan, tripGeometry, t, walkSegmentColor]
  );

  const tripSummaryView = useMemo(
    () => (tripPlan ? buildTripSummaryView({ plan: tripPlan, geometry: tripGeometry, t }) : null),
    [tripPlan, tripGeometry, t]
  );

  // La selección de tramo pertenece a UN viaje: al cambiar de viaje, se reinicia. La tarjeta también
  // se repliega, para que el viaje nuevo se vea en el mapa; forzarla abierta en cada cambio de plan
  // era lo que la volvía imposible de quitar de en medio, porque el plan se rehace al mover el origen.
  useEffect(() => {
    setSelectedLegId(null);
    setSegmentCallout(null);
    setItineraryExpanded(false);
  }, [tripPlan?.id]);

  // Trazado de UNA ruta completa en el modo exploración (polyline almacenada válida u OSRM).
  const searchRouteCoordinates = useRoadRouteCoordinates({
    stops: searchRouteRequest?.stops ?? [],
    encodedPolyline: searchRouteRequest?.encodedPolyline ?? null,
  });

  // El ETA mide el tiempo del bus hasta la parada de abordaje (no hasta el destino final).
  // Fuera del flujo de destino (p. ej. explorar rutas) se usa el punto del pasajero como objetivo.
  const etaStopLocation = boardingStop ?? passengerPoint;

  // Trazado por el que el bus está obligado a circular. Se envía al backend para que el ETA siga la
  // ruta real y no el atajo que devolvería un ruteo libre bus→parada. Con un viaje activo es el
  // trazo del PRIMER tramo de bus (el que el pasajero está esperando).
  const firstBusLegGeometry = useMemo(() => {
    const firstBusLeg = tripPlan?.legs.find(isBusLeg);
    return firstBusLeg ? tripGeometry[firstBusLeg.id]?.coordinates ?? [] : [];
  }, [tripPlan, tripGeometry]);

  const etaRouteCoordinates =
    firstBusLegGeometry.length >= 2
      ? firstBusLegGeometry
      : searchRouteCoordinates.length >= 2
        ? searchRouteCoordinates
        : routeCoordinates;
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

  const { eta, loading: etaLoading, error: etaError, lastUpdatedAt, isStale, refetch: refetchEta, busFixStale } = useDynamicETA({
    busId: selectedBusId || '',
    stopLocation: etaStopLocation,
    enabled: Boolean(selectedBusId && etaStopLocation),
    routePolyline: etaRoutePolyline,
    stopsAheadCount: etaStopsAhead,
    routeId: activeRouteId ?? undefined,
  });

  const handlePlaceSelect = (place: SelectedPlace) => {
    // NO tocamos el estado del mapa aquí. El centro y los marcadores se aplican
    // solo cuando se confirma que hay ruta (handleDestinationResolved).
    // Guardamos la referencia para el Modo 2 (tap en mapa para origen).
    setFinalDestinationPlace(place);
  };

  // Aplica una sugerencia de ruta (parada de abordaje → bajada) al mapa. Lógica común entre
  // el buscador y el tap en el mapa.
  const applyDestinationSuggestion = useCallback((
    place: SelectedPlace,
    suggestion: DestinationRouteSuggestion,
    originOverride?: TransportCoordinate
  ) => {
    // Destino REAL elegido por el usuario.
    const realDestination: MapCoordinate = {
      latitude: Number(place.latitude),
      longitude: Number(place.longitude),
    };

    // Ojo: aquí NO se descuenta el cupo de invitado. Esta función también se llama al cambiar de
    // ruta alternativa, y esas ya venían resueltas en la misma petición: cobrarlas otra vez hacía
    // que comparar tres opciones costara tres usos de los veinte. El descuento vive en los dos
    // puntos que sí llaman al backend (`handleDestinationResolved` y `resolveAndApplyDestination`).

    // Verificar que la parada de abordaje esté en dirección al destino desde la ubicación del pasajero
    const passengerOrigin = originOverride ?? getPassengerOrigin();
    // Punto de partida del itinerario, congelado aquí: el mismo con el que se resolvió la ruta.
    setTripOrigin(passengerOrigin);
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
      // Este aviso solo iba a la consola: la app sabía que estaba mandando al pasajero a un bus
      // que se aleja de su destino y no se lo decía. Se avisa una vez por parada para no repetirlo
      // en cada recálculo del mismo viaje.
      if (warnedOppositeStopRef.current !== suggestion.originStop.id) {
        warnedOppositeStopRef.current = suggestion.originStop.id;
        showAlert(t('map.oppositeDirectionTitle'), t('map.oppositeDirectionMessage'));
      }
    }

    // El punto destino en el mapa es el lugar real buscado.
    setSelectedPlace(place);
    setFinalDestinationPlace(place);
    setPassengerPoint(realDestination);
    // Guarda la sugerencia: de aquí se deriva la parada de abordaje (objetivo del ETA).
    setActiveSuggestion(suggestion);
    setExploredRoute(null);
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

    // El trazado del viaje (caminatas + tramos de bus, sin techo de 3 buses) lo derivan
    // `buildTripPlan` + `useTripPlanGeometry` a partir de la sugerencia: aquí no se reparte nada en
    // slots. El trazado de exploración de una ruta suelta sí se descarta.
    setSearchRouteRequest(null);
  }, [setSelectedPlace, setPassengerPoint, lockRoute, setActiveSuggestion, getPassengerOrigin, t]);

  const handleDestinationResolved = useCallback((payload: {
    place: SelectedPlace;
    suggestion: DestinationRouteSuggestion | null;
  }) => {
    if (payload.suggestion) {
      // Una resolución de destino = un uso del cupo, independientemente de cuántas alternativas
      // consulte después el pasajero sobre ese mismo destino.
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
      setSearchRouteOrigin(null);
      setSearchRouteDestination(null);
      setFinalDestinationPlace(null);
      setTripOrigin(null);
      openNoRouteModal();
    }
  }, [applyDestinationSuggestion, getPassengerOrigin, setActiveSuggestion, openNoRouteModal]);

  const retryDestinationRef = useRef<
    ((place: SelectedPlace, originOverride?: TransportCoordinate) => Promise<boolean>) | null
  >(null);

  // Resuelve y aplica la ruta para un lugar (destino). Mismo pipeline que el buscador; se usa al
  // tocar el mapa o al recalcular cuando cambia el origen. Devuelve true si encontró ruta.
  const resolveAndApplyDestination = useCallback(async (place: SelectedPlace, originOverride?: TransportCoordinate): Promise<boolean> => {
    const origin = originOverride ?? getPassengerOrigin();
    const destination: TransportCoordinate = { latitude: place.latitude, longitude: place.longitude };

    // Resolver una ruta puede tardar varios segundos con red móvil lenta. Sin este indicador la
    // app parecía congelada y el usuario volvía a tocar, creyendo que no se había registrado.
    setResolvingDestination(true);
    try {
      const suggestions = await suggestRoutesForDestination(origin, destination);
      const suggestion = suggestions[0] ?? null;
      if (suggestion) {
        applyDestinationSuggestion(place, suggestion, origin);
        setAlternativeSuggestions(suggestions);
        return true;
      }

      // Sin ruta que conecte: se muestra un modal y NO se modifica el mapa.
      // El mapa conserva su posición y cualquier ruta activa previa.
      openNoRouteModal();
      return false;
    } catch (error) {
      // Un fallo de red no es "no hay ruta": se dice lo que pasó y se puede reintentar.
      console.warn('[Map] No se pudo resolver la ruta para el destino.', error);
      showAlert(t('common.loadErrorTitle'), t('common.loadErrorHint'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.retry'), onPress: () => void retryDestinationRef.current?.(place, originOverride) },
      ]);
      return false;
    } finally {
      setResolvingDestination(false);
    }
  }, [getPassengerOrigin, applyDestinationSuggestion, openNoRouteModal, t]);
  retryDestinationRef.current = resolveAndApplyDestination;

  // Demo: el recorrido abre el mapa con un viaje ya calculado.
  const demoTripOpened = useRef(false);
  useEffect(() => {
    if (DEMO_START !== 'trip' || !location || demoTripOpened.current) return;
    demoTripOpened.current = true;
    void resolveAndApplyDestination({
      place_id: `coord:${DEMO_DESTINATION.latitude},${DEMO_DESTINATION.longitude}`,
      description: DEMO_DESTINATION.name,
      structured_formatting: { main_text: DEMO_DESTINATION.name, secondary_text: '' },
      latitude: DEMO_DESTINATION.latitude,
      longitude: DEMO_DESTINATION.longitude,
    } as SelectedPlace);
  }, [location, resolveAndApplyDestination]);

  const handleRouteSelect = useCallback((route: RouteSearchResult) => {
    const built = buildRoutePointsFromStops(route.routeStops.map((routeStop) => ({
      id: routeStop.stop.id,
      name: routeStop.stop.name,
      lat: routeStop.stop.lat,
      lng: routeStop.stop.lng,
    })));

    // Una ruta directa: se muestra completa, fija y sin destino puntual ni caminata.
    lockRoute(route.route.id);
    setExploredRoute(route);
    setActiveSuggestion(null);
    setFinalDestinationPlace(null);
    setTripOrigin(null);
    setAlternativeSuggestions([]);
    setSelectedPlace(null);
    setPassengerPoint(null);
    setSearchRouteOrigin(built.origin);
    setSearchRouteDestination(built.destination);
    setSearchRouteRequest({ stops: built.coordinates, encodedPolyline: route.route.polyline });
  }, [lockRoute, setSelectedPlace, setPassengerPoint]);

  const handleSearchStateChange = useCallback((state: SearchSheetPublicState) => {
    setSearchState(state);
    setSearchSheetState(state);
  }, [setSearchState]);

  const handleSelectionTargetChange = useCallback((target: 'origin' | 'destination') => {
    setSelectionTarget(target);
  }, []);

  const centerOnUser = useCallback(() => {
    if (mapRef.current) {
      mapRef.current.centerOnUser();
    }
  }, []);

  // Coordenada del usuario para el mapa. Se memoriza por VALOR: `location` es un objeto nuevo en
  // cada lectura del GPS aunque las coordenadas no hayan cambiado, y sin esto el mapa recibiría
  // props nuevas continuamente.
  const userCoordinate = useMemo(
    () =>
      location
        ? { latitude: location.coords.latitude, longitude: location.coords.longitude }
        : null,
    [location?.coords.latitude, location?.coords.longitude]
  );

  const initialCenter = useMemo(
    () => ({ latitude: region.latitude, longitude: region.longitude }),
    // El centro inicial solo se lee al montar el mapa; seguir a `region` provocaría un prop nuevo
    // en cada gesto de arrastre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const searchLocationParam = useMemo(() => {
    const coordinate = userCoordinate ?? defaultCoordinates;
    return `${coordinate.latitude},${coordinate.longitude}`;
  }, [userCoordinate, defaultCoordinates]);

  const effectiveRouteOrigin = searchRouteOrigin ?? routeOrigin;
  const baseRouteDestination = searchRouteDestination ?? routeDestination;

  // Trazado de exploración (una ruta suelta, sin destino). Con un viaje activo el mapa dibuja
  // SOLO los tramos del itinerario, así que este slot queda vacío para no superponer dos trazados.
  const explorationRouteCoordinates = useMemo(() => {
    if (tripPlan) {
      return [] as MapCoordinate[];
    }
    return searchRouteCoordinates.length > 0 ? searchRouteCoordinates : routeCoordinates;
  }, [tripPlan, searchRouteCoordinates, routeCoordinates]);

  const lastBusLeg = useMemo(() => {
    const busLegs = (tripPlan?.legs ?? []).filter(isBusLeg);
    return busLegs.length > 0 ? busLegs[busLegs.length - 1] : null;
  }, [tripPlan]);

  // El marcador "bájate aquí" se ubica en el punto REAL de bajada del último bus: el punto sobre el
  // trazado cuando la ruta pasa junto al destino sin parada formal (`alightPoint`), y la parada de
  // bajada en cualquier otro caso. Nunca en el fin del trazo dibujado, que es una proyección sobre
  // la carretera y puede quedar unos metros desviada de la parada.
  const effectiveRouteDestination = useMemo(() => {
    if (!lastBusLeg) {
      return baseRouteDestination;
    }
    return {
      latitude: lastBusLeg.to.coordinate.latitude,
      longitude: lastBusLeg.to.coordinate.longitude,
      address: baseRouteDestination?.address ?? lastBusLeg.to.label,
    };
  }, [lastBusLeg, baseRouteDestination]);

  // Texto de la burbuja por tramo ("6 min · 450 m"), tomado del itinerario ya traducido.
  const calloutTextByLegId = useMemo(() => {
    const byId: Record<string, string> = {};
    tripLegViews.forEach((leg) => {
      byId[leg.id] = leg.mapCalloutText;
    });
    return byId;
  }, [tripLegViews]);

  // Lo que los manejadores de toque solo necesitan LEER, en un ref. `tripSegments` cambia en cada
  // paso del dibujado progresivo: si los manejadores dependieran de él, el mapa recibiría un
  // `onSegmentPress` nuevo decenas de veces por segundo y volvería a reconciliarse entero justo
  // mientras el trazo se está animando, que es cuando peor sienta.
  const segmentLookupRef = useRef({
    segments: tripSegments,
    calloutTextByLegId,
    bounds: tripBoundsCoordinates,
    selectedLegId,
  });
  segmentLookupRef.current = {
    segments: tripSegments,
    calloutTextByLegId,
    bounds: tripBoundsCoordinates,
    selectedLegId,
  };

  /**
   * Burbuja de un tramo anclada a `coordinate`. El punto se PROYECTA sobre el trazo: el dedo cae
   * en algún lugar del área de toque (40 px de ancho), no exactamente sobre la línea, y sin
   * proyectar la etiqueta saldría flotando al lado del trazado. Sin coordenada (selección desde el
   * itinerario) se ancla en el centro del tramo.
   */
  const buildSegmentCallout = useCallback(
    (segmentId: string, coordinate?: MapCoordinate): TripSegmentCallout | null => {
      const { segments, calloutTextByLegId: texts } = segmentLookupRef.current;
      const segment = segments.find((candidate) => candidate.id === segmentId);
      const text = texts[segmentId];
      if (!segment || !text) {
        return null;
      }
      const points = segment.fullCoordinates ?? segment.coordinates;
      const anchor = coordinate ? nearestPointOnPolyline(coordinate, points) : polylineMidpoint(points);
      if (!anchor) {
        return null;
      }
      return {
        segmentId,
        coordinate: { latitude: anchor.latitude, longitude: anchor.longitude },
        text,
        color: segment.color,
      };
    },
    []
  );

  // Instante del último toque sobre un tramo: en ambas plataformas ese mismo gesto puede llegar
  // además como "toque sobre el mapa", y sin esta guarda la burbuja se borraría a sí misma.
  const lastSegmentPressAtRef = useRef(0);

  /**
   * Toque sobre el trazado EN EL MAPA. Resalta el tramo y muestra su tiempo y distancia justo
   * donde el usuario tocó; la cámara no se mueve. Reencuadrar en cada toque era lo que hacía que
   * el mapa pareciera moverse solo — en Google Maps tocar un tramo tampoco cambia el encuadre.
   */
  const handleSegmentPressOnMap = useCallback(
    (segmentId: string, coordinate?: MapCoordinate) => {
      lastSegmentPressAtRef.current = Date.now();
      setSelectedLegId(segmentId);
      setSegmentCallout(buildSegmentCallout(segmentId, coordinate));
    },
    [buildSegmentCallout]
  );

  /**
   * Selección desde el ITINERARIO: aquí sí se encuadra el tramo, porque el usuario no está
   * señalando un punto del mapa sino pidiendo "enséñame esta parte". El segundo toque deselecciona
   * y devuelve el encuadre al viaje completo.
   */
  const handleSelectLegFromCard = useCallback(
    (segmentId: string) => {
      const { segments, bounds, selectedLegId: current } = segmentLookupRef.current;
      const next = current === segmentId ? null : segmentId;
      const target =
        next === null ? bounds : segments.find((segment) => segment.id === next)?.fullCoordinates ?? [];
      if (target.length >= 2) {
        mapRef.current?.fitToCoordinates(target);
      }
      // Desplegada, la tarjeta taparía justo el tramo que se acaba de pedir ver.
      setItineraryExpanded(false);
      setSelectedLegId(next);
      setSegmentCallout(next === null ? null : buildSegmentCallout(next));
    },
    [buildSegmentCallout]
  );

  const handleMapClick = useCallback((coordinate: { latitude: number; longitude: number }) => {
    // Toque fuera del trazado: se retiran el resalte y la burbuja, como en Google Maps. El toque
    // sobre un tramo también puede llegar hasta aquí, así que se respeta el que acaba de ocurrir.
    if (Date.now() - lastSegmentPressAtRef.current > 350) {
      setSelectedLegId(null);
      setSegmentCallout(null);
    }

    // Modo 1 (origen = GPS): los taps en el mapa se ignoran por diseño.
    if (selectionTarget !== 'origin') {
      return;
    }
    // Modo 2 requiere que ya haya un destino fijado antes de elegir el origen en el mapa.
    if (!finalDestinationPlace) {
      // Antes esto era un `return` mudo: el usuario tocaba el mapa una y otra vez creyendo que no
      // respondía. Se avisa una sola vez para explicar el orden, sin machacar en cada toque.
      if (!warnedDestinationFirstRef.current) {
        warnedDestinationFirstRef.current = true;
        showAlert(t('map.destinationFirstTitle'), t('map.destinationFirstMessage'));
      }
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
  }, [selectionTarget, finalDestinationPlace, resolveAndApplyDestination, t]);

  // Al navegar manualmente entre rutas se descarta el trazado del buscador para ver la ruta elegida.
  const clearSearchTrace = useCallback(() => {
    setSearchRouteRequest(null);
    setSearchRouteOrigin(null);
    setSearchRouteDestination(null);
    setActiveSuggestion(null);
    setFinalDestinationPlace(null);
    setTripOrigin(null);
    setAlternativeSuggestions([]);
    setManualOrigin(null);
    setOriginLabel(null);
    setSelectedPlace(null);
    setPassengerPoint(null);
    setExploredRoute(null);
    unlockRoute();
  }, [setSelectedPlace, setPassengerPoint, setActiveSuggestion, unlockRoute]);

  const handleMapInteractionStart = useCallback(() => setIsMapInteracting(true), []);
  const handleMapInteractionEnd = useCallback(() => setIsMapInteracting(false), []);

  // Selección de una ruta alternativa desde la tarjeta de viaje: reaplica el mismo pipeline con
  // esa sugerencia y el destino actual.
  const handleSelectAlternative = useCallback((routeId: string) => {
    const suggestion = alternativeSuggestions.find((candidate) => candidate.route.id === routeId);
    if (suggestion && finalDestinationPlace) {
      applyDestinationSuggestion(finalDestinationPlace, suggestion);
    }
  }, [alternativeSuggestions, finalDestinationPlace, applyDestinationSuggestion]);

  // Con algo elegido se muestra SOLO su tarjeta; al cerrarla vuelve el buscador.
  const hasSelection = Boolean(tripPlan || exploredRoute);
  useEffect(() => {
    // El buscador se desmonta sin avisar: sin esto podría quedar registrado como desplegado.
    if (hasSelection) {
      handleSearchStateChange('neutral');
    }
  }, [hasSelection, handleSearchStateChange]);

  const locationAction = useMemo(
    () =>
      locationDenied && !location
        ? {
            text: t('map.fromDefaultTerminal'),
            actionLabel: canAskLocation || Platform.OS === 'web' ? t('eta.allowLocation') : t('eta.openDeviceSettings'),
            onPress: () =>
              canAskLocation || Platform.OS === 'web' ? retryLocation() : void Linking.openSettings(),
          }
        : null,
    [locationDenied, location, canAskLocation, retryLocation, t]
  );

  const coordinatesOfLeg = useCallback((legId: string) => {
    const segment = segmentLookupRef.current.segments.find((candidate) => candidate.id === legId);
    return segment?.fullCoordinates ?? segment?.coordinates ?? [];
  }, []);

  const focusBoarding = useCallback(() => {
    if (tripPlan) {
      mapRef.current?.fitToCoordinates(boardingFocus(tripPlan, coordinatesOfLeg, userCoordinate));
    }
  }, [tripPlan, coordinatesOfLeg, userCoordinate]);

  const focusAlight = useCallback(() => {
    if (tripPlan) {
      mapRef.current?.fitToCoordinates(alightFocus(tripPlan, coordinatesOfLeg));
    }
  }, [tripPlan, coordinatesOfLeg]);

  const tripSteps = useMemo(() => {
    const busLegs = (tripPlan?.legs ?? []).filter(isBusLeg);
    if (busLegs.length === 0) {
      return [];
    }
    const first = busLegs[0];
    const last = busLegs[busLegs.length - 1];
    return [
      { text: t('map.legBoardAt').replace('{stop}', first.from.label), onPress: focusBoarding },
      {
        text: last.alightPoint ? t('map.getOffOnRoute') : t('map.legGetOffAt').replace('{stop}', last.to.label),
        onPress: focusAlight,
      },
    ];
  }, [tripPlan, t, focusBoarding, focusAlight]);

  // Con un bus en vivo la pregunta es "¿dónde lo espero?": una vez por viaje, tras ver el recorrido
  // entero, el mapa se acerca al pasajero y a su parada. Después no vuelve a moverse solo.
  const liveFocusedPlanRef = useRef<string | null>(null);
  // El bus sintético de la terminal (cuando nadie transmite) no cuenta como bus en vivo.
  const hasLiveBus =
    Boolean(selectedBusId && !selectedBusId.startsWith(STATIC_BUS_ID_PREFIX)) &&
    !noBusesActive &&
    !busFixStale &&
    busApproaching !== false;
  const geometryReady = Boolean(tripPlan?.legs.every((leg) => (tripGeometry[leg.id]?.coordinates.length ?? 0) >= 2));
  useEffect(() => {
    if (!tripPlan || !hasLiveBus || !geometryReady || liveFocusedPlanRef.current === tripPlan.id) {
      return;
    }
    const timer = setTimeout(() => {
      liveFocusedPlanRef.current = tripPlan.id;
      focusBoarding();
    }, LIVE_FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [tripPlan, hasLiveBus, geometryReady, focusBoarding]);

  // 1) Al cerrar la tarjeta el mapa vuelve a donde está el pasajero (o a la terminal sin GPS).
  const closeCard = useCallback(() => {
    clearSearchTrace();
    liveFocusedPlanRef.current = null;
    if (userCoordinate) {
      mapRef.current?.centerOnUser();
    } else {
      mapRef.current?.fitToCoordinates([defaultCoordinates]);
    }
  }, [clearSearchTrace, userCoordinate, defaultCoordinates]);

  const cardTitle = tripPlan
    ? finalDestinationPlace?.structured_formatting.main_text ?? ''
    : exploredRoute?.route.name ?? '';
  const cardSubtitle = tripPlan
    ? tripPlan.legs.filter(isBusLeg).map((leg) => leg.route.name).join(' → ')
    : exploredRoute
      ? `${exploredRoute.route.originTerminalName} → ${exploredRoute.route.destinationTerminalName}`
      : null;

  // --- Posiciones calculadas para elementos flotantes ---
  // Márgenes responsivos desde los bordes de la pantalla.
  const edgeMargin = getEdgeMargin(isDesktop, isTablet, isSmallPhone);
  // Tamaño del botón de cierre (zona top-left).
  const closeButtonSize = getControlButtonSize(isDesktop, isTablet, isSmallPhone);
  // Offset vertical seguro DENTRO del área de mapa. El `SafeAreaView` de `ScreenShell` ya deja el
  // contenedor por debajo del notch, así que aquí solo hace falta el margen base: volver a sumar
  // `insets.top` bajaba toda la pila (controles → ETA → itinerario) unos 60 px de más.
  const safeTopOffset = edgeMargin + (isLandscape ? 8 : isDesktop ? 12 : 10);
  // Alto sobre el que se reparte: el del contenedor real, con la ventana como red de seguridad
  // hasta que llega la primera medida.
  const overlayAreaHeight = mapAreaHeight > 0 ? mapAreaHeight : windowHeight;
  // Escritorio web: pantalla horizontal, así que buscador y viaje van en una columna lateral fija y
  // el mapa ocupa el resto, en lugar de apilar una hoja móvil sobre el mapa.
  const isWideWeb = Platform.OS === 'web' && isDesktop;
  // Sin botón de cierre (modo mapa) el botón de menú flota sobre la esquina superior izquierda.
  const sideTopSpace = onClose ? 0 : SIDE_TOP_SPACE;

  // --- Reparto vertical de la pantalla, de arriba abajo y sin solapes ---
  // 1) columna de controles (arriba, medida)  2) tarjeta de viaje  3) buscador.
  // La aritmética vive en `computeMapOverlayLayout` (módulo puro con tests): las constantes
  // estimadas a ojo eran la causa de los solapamientos y nadie podía comprobarlas.
  const { tripCardBottomOffset, tripCardMaxHeight, tripCardNeedsCompactWidth, searchSheetCoversMap } =
    useMemo(
      () =>
        computeMapOverlayLayout({
          windowHeight: overlayAreaHeight,
          safeTopOffset,
          controlsHeight,
          searchSheetState,
          searchSheetAbsent: hasSelection,
          device: { isDesktop, isTablet, isLandscape, isSmallPhone },
        }),
      [overlayAreaHeight, safeTopOffset, controlsHeight, searchSheetState, hasSelection, isDesktop, isTablet, isLandscape, isSmallPhone]
    );

  // La tarjeta de viaje se retira si hay un modal abierto o si el buscador está desplegado sobre
  // el mapa (ahí ya ocupa toda la pantalla y taparía la tarjeta).
  const tripCardVisible = hasSelection && overlayState.areOverlaysVisible;

  // Pila de la esquina superior izquierda: lo que va debajo del botón de cerrar.
  const topLeftStack = useMemo(
    () => ({
      closeButtonTop: safeTopOffset,
      nextTop: onClose ? safeTopOffset + closeButtonSize + ELEMENT_GAP : safeTopOffset,
    }),
    [safeTopOffset, onClose, closeButtonSize]
  );

  // Sin botón de cierre (modo mapa) la hamburguesa del navegador ocupa esa esquina.
  const noticesTop = onClose ? topLeftStack.nextTop : Math.max(topLeftStack.nextTop, 100);

  // Props derivadas del ETA, memorizadas: se recrearían en cada paso del dibujado progresivo y
  // obligarían a repintar la tarjeta entera decenas de veces por segundo.
  const etaCardData = useMemo(
    () =>
      eta
        ? {
            durationText: eta.durationText,
            durationSeconds: eta.durationSeconds,
            freeFlowDurationSeconds: eta.freeFlowDurationSeconds,
            trafficFactor: eta.trafficFactor,
            anchorMs: eta.anchorMs,
            source: eta.source,
          }
        : null,
    [eta]
  );

  const etaAlternatives = useMemo(
    () =>
      alternativeSuggestions
        .filter((candidate) => candidate.route.id !== activeSuggestion?.route.id)
        .map((candidate) => ({
          id: candidate.route.id,
          routeName: candidate.route.name,
          approxDurationText: formatDuration(candidate.approxDurationSeconds),
          selected: false,
        })),
    [alternativeSuggestions, activeSuggestion?.route.id]
  );

  // Próxima salida y pasaje del primer bus del viaje (o de la ruta que se explora).
  const busLegs = tripPlan?.legs.filter(isBusLeg) ?? [];
  const timetableLeg = busLegs[0] ?? null;
  const timetableRoute = timetableLeg?.route ?? exploredRoute?.route ?? null;
  const stopSeq = (stopId: string | undefined) =>
    timetableLeg?.routeStops.find((item) => item.stop.id === stopId)?.stopOrder ?? null;
  const timetable = useTripTimetable({
    routeId: timetableRoute?.id ?? null,
    routeName: timetableRoute?.name ?? null,
    boardSeq: stopSeq(timetableLeg?.boardStop.id),
    alightSeq: stopSeq(timetableLeg?.alightStop.id),
  });
  // Con trasbordos no se muestra: el precio de un solo bus parecería el del viaje entero.
  const fareText = busLegs.length <= 1 ? timetable.fareText : null;

  // Resumen del viaje en una línea. Con itinerario viene del plan; en exploración (ruta elegida sin
  // destino) se cae al texto aproximado de la sugerencia.
  const tripSummaryText = useMemo(() => {
    if (tripSummaryView) {
      return [tripSummaryView.durationText, tripSummaryView.walkText, tripSummaryView.transferText, fareText]
        .filter(Boolean)
        .join(' · ');
    }
    const alightName = activeSuggestion?.destinationStop.name;
    if (activeSuggestion && alightName) {
      return t('map.tripSummary')
        .replace('{duration}', formatDuration(activeSuggestion.approxDurationSeconds))
        .replace('{stop}', alightName);
    }
    return fareText;
  }, [tripSummaryView, activeSuggestion, fareText, t]);

  // Estado del ETA agrupado: la tarjeta lo pinta como cabecera. Memorizado por la misma razón que
  // `etaCardData` — durante el dibujado progresivo este render se repite muchas veces por segundo.
  const etaHeaderProps = useMemo(
    () => ({
      selectedBusId,
      hasStopLocation: Boolean(etaStopLocation),
      loading: etaLoading,
      error: etaError,
      eta: etaCardData,
      lastUpdatedAt,
      isStale,
      boardingStopName: activeSuggestion?.originStop.name ?? null,
      noBusesActive,
      departure: timetable.departure,
      busPassedStop: busApproaching === false,
      onRetry: refetchEta,
    }),
    [
      selectedBusId,
      etaStopLocation,
      etaLoading,
      etaError,
      etaCardData,
      lastUpdatedAt,
      isStale,
      activeSuggestion,
      noBusesActive,
      timetable.departure,
      busApproaching,
      refetchEta,
    ]
  );

  // Aviso "tu bus está cerca" sobre el ETA de la parada de abordaje. Vive aquí y no en la tarjeta,
  // que se desmonta mientras el buscador está desplegado.
  const arrivalAlert = useArrivalAlert({
    targetKey: busApproaching === false ? null : arrivalAlertKey(activeRouteId, boardingStop),
    reliable: Boolean(selectedBusId) && !noBusesActive && !busFixStale,
    eta,
    routeName: activeRouteName ?? '',
  });
  const etaFooter = useMemo(
    () =>
      arrivalAlert.available || arrivalAlert.armed ? (
        <ArrivalAlertControl colors={colors} alert={arrivalAlert} />
      ) : null,
    [
      colors,
      arrivalAlert.available,
      arrivalAlert.armed,
      arrivalAlert.fired,
      arrivalAlert.alreadyClose,
      arrivalAlert.inAppOnly,
      arrivalAlert.toggle,
    ]
  );

  const toggleItineraryExpanded = useCallback(() => setItineraryExpanded((value) => !value), []);
  const handleNoRouteDismiss = useCallback(() => {
    clearSearchTrace();
    setNoRouteResetKey((key) => key + 1);
    closeNoRouteModal();
  }, [clearSearchTrace, closeNoRouteModal]);

  const tripCard = tripCardVisible ? (
          <TripSheetCard
            colors={colors}
            title={cardTitle}
            subtitle={cardSubtitle}
            steps={tripSteps}
            locationAction={tripPlan ? locationAction : null}
            eta={etaHeaderProps}
            etaFooter={etaFooter}
            summaryText={tripSummaryText}
            legs={tripLegViews}
            selectedLegId={selectedLegId}
            onSelectLeg={handleSelectLegFromCard}
            expanded={itineraryExpanded}
            onToggleExpanded={toggleItineraryExpanded}
            onClearTrip={closeCard}
            alternatives={etaAlternatives}
            onSelectAlternative={handleSelectAlternative}
            bottomOffset={tripCardBottomOffset}
            maxHeight={isWideWeb ? Math.max(0, overlayAreaHeight - sideTopSpace - edgeMargin * 2) : tripCardMaxHeight}
            compactWidth={tripCardNeedsCompactWidth}
            docked={isWideWeb}
          />
  ) : null;

  const searchPanel = (
    <OpenSourcePlacesSearch
        docked={isWideWeb}
        onPlaceSelect={handlePlaceSelect}
        onRouteSelect={handleRouteSelect}
        onDestinationResolved={handleDestinationResolved}
        selectionTarget={selectionTarget}
        onSelectionTargetChange={handleSelectionTargetChange}
        placeholder={t('map.whereTo')}
        countryCode="PA"
        location={searchLocationParam}
        hasUserLocation={Boolean(userCoordinate)}
        radius={50000}
        onSearchStateChange={handleSearchStateChange}
        mapInteracting={isMapInteracting}
        originLabel={originLabel}
        hasDestination={Boolean(finalDestinationPlace)}
        onClearSelection={clearSearchTrace}
        resetKey={noRouteResetKey}
        onEnableLocation={locationAction?.onPress}
      />
  );

  return (
    <ScreenShell backgroundColor={colors.gray100} contentStyle={{ flex: 1 }}>
      {/* El mapa no lleva la cabecera verde: sin esto hereda sus iconos blancos sobre fondo claro. */}
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <View style={isWideWeb ? styles.wideRow : styles.fill}>
      {isWideWeb ? (
        <View style={[styles.sidePanel, { backgroundColor: colors.white, borderColor: colors.gray200 }]}>
          <View style={[styles.sideContent, { marginTop: sideTopSpace }]}>{hasSelection ? tripCard : searchPanel}</View>
        </View>
      ) : null}
      <View style={styles.mapContainer} onLayout={handleMapAreaLayout}>
        <OpenFreeMapView
          ref={mapRef}
          initialCenter={initialCenter}
          location={userCoordinate}
          routeCoordinates={explorationRouteCoordinates}
          segments={tripSegments}
          selectedSegmentId={selectedLegId}
          onSegmentPress={handleSegmentPressOnMap}
          segmentCallout={segmentCallout}
          boundsCoordinates={tripBoundsCoordinates}
          bottomInset={hasSelection && !isWideWeb ? Math.round(Math.min(300, overlayAreaHeight * 0.4)) : 0}
          stops={activeRouteStops}
          alightStopId={lastBusLeg && !lastBusLeg.alightPoint ? lastBusLeg.alightStop.id : null}
          selectedPlace={selectedPlace}
          routeOrigin={effectiveRouteOrigin}
          routeDestination={effectiveRouteDestination}
          routeDestinationLabel={activeSuggestion ? t('map.markerAlightStop') : null}
          manualOrigin={manualOrigin}
          passengerPoint={passengerPoint}
          incidents={mapIncidents}
          onRegionChange={setRegion}
          onMapClick={handleMapClick}
          onInteractionStart={handleMapInteractionStart}
          onInteractionEnd={handleMapInteractionEnd}
          // Con un viaje activo, tocar una línea SELECCIONA el tramo (`onSegmentPress`); el área de
          // toque de la ruta suelta solo aplica en exploración, donde el toque fija el origen.
          enablePolylineHitArea={!tripPlan}
          onPolylineTap={tripPlan ? undefined : handleMapClick}
        />

        {/* Overlay de cierre (modo híbrido) — zona top-left */}
        {onClose && overlayState.areOverlaysVisible ? (
          <MapOverlayContainer zone="top-left" topOffset={topLeftStack.closeButtonTop} style={{ left: edgeMargin }}>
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

        {/* Incidentes: bajo la pila superior izquierda. */}
        {overlayState.areOverlaysVisible && !searchSheetCoversMap && !itineraryExpanded ? (
          <View style={[styles.notices, { top: noticesTop, left: edgeMargin }]}>
            <MapIncidentsChip
              colors={colors}
              incidents={incidents}
              failed={incidentsFailed}
              onRetry={refetchIncidents}
            />
          </View>
        ) : null}

        <MapControlsPanel
          topOffset={safeTopOffset}
          onHeightChange={handleControlsHeightChange}
          colors={colors}
          location={location}
          onCenterUser={centerOnUser}
          demoMode={DEMO_MODE}
          overlaysVisible={overlayState.areOverlaysVisible}
        />

        {/* Única tarjeta inferior: cuándo llega el bus y qué recorrido hay que hacer. */}
        {isWideWeb ? null : tripCard}
        {/* Resolviendo un destino: sin esta señal el mapa parece congelado durante la espera. */}
        {resolvingDestination ? (
          <View pointerEvents="none" style={styles.resolvingOverlay}>
            <View style={[styles.resolvingCard, { backgroundColor: colors.white }]}>
              <Text style={[styles.resolvingText, { color: colors.gray700 }]}>
                {t('map.calculating')}
              </Text>
              <SkeletonList count={2} framed={false} label={t('map.calculating')} />
            </View>
          </View>
        ) : null}
      </View>
      </View>

      <NoRouteModal visible={noRouteModalVisible} onDismiss={handleNoRouteDismiss} />

      {hasSelection || isWideWeb ? null : searchPanel}
    </ScreenShell>
  );
}

// Hueco superior de la columna lateral: ahí queda el botón de menú, que flota sobre la esquina.
const SIDE_TOP_SPACE = 72;
const SIDE_PANEL_WIDTH = 420;

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  wideRow: {
    flex: 1,
    flexDirection: 'row',
  },
  sidePanel: {
    width: SIDE_PANEL_WIDTH,
    borderRightWidth: 1,
    zIndex: 5,
  },
  sideContent: {
    flex: 1,
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
  },
  notices: {
    position: 'absolute',
    maxWidth: 220,
    gap: ELEMENT_GAP,
    zIndex: 20,
    pointerEvents: 'box-none',
  },
  resolvingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resolvingCard: {
    width: 280,
    gap: 12,
    padding: 16,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 6,
  },
  resolvingText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
