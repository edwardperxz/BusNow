import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  TextInput,
  FlatList,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Animated,
  ScrollView,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { PanGestureHandler, State } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

import { getTheme } from '../styles/colors';
import { useSettings } from '../context/SettingsContext';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { getPlaceDetails, searchPlaces } from '../services/mapProviders';
import { DestinationRouteSuggestion, RouteSearchResult } from '../services/supabaseTransport';
import { useSearchController } from '../features/map/hooks/useSearchController';
import { RECENT_PLACES_KEY } from '../services/searchHistoryStore';
import { useAuth } from '../context/AuthContext';
import { getDeviceId } from '../utils/deviceId';
import { SAME_STREET_RADIUS_METERS, DESTINATION_RADIUS_METERS } from '../features/map/constants';
import { getSearchSheetPartialHeight, getSearchSheetPeekHeight } from './searchSheetMetrics';
import { translate } from '../services/i18n';

interface Place {
  place_id: string;
  description: string;
  structured_formatting: {
    main_text: string;
    secondary_text: string;
  };
  geometry?: {
    location: {
      lat: number;
      lng: number;
    };
  };
}

interface RecentPlace extends Place {
  latitude: number;
  longitude: number;
  timestamp: number;
}

interface GooglePlacesSearchProps {
  onPlaceSelect: (place: Place & { latitude: number; longitude: number }) => void;
  onRouteSelect?: (route: RouteSearchResult) => void;
  onDestinationResolved?: (payload: {
    place: Place & { latitude: number; longitude: number };
    suggestion: DestinationRouteSuggestion | null;
  }) => void;
  selectionTarget?: 'origin' | 'destination';
  onSelectionTargetChange?: (target: 'origin' | 'destination') => void;
  placeholder?: string;
  countryCode?: string;
  location?: string;
  radius?: number;
  onSearchStateChange?: (state: 'hidden' | 'neutral' | 'expanded') => void;
  // El usuario está arrastrando el mapa: colapsar el sheet (auto-hide estilo Waze).
  mapInteracting?: boolean;
  // Dirección del punto tocado como origen en Modo 2 (subtítulo de la barra).
  originLabel?: string | null;
  // Si ya hay un destino fijado (controla placeholder y borrado en Modo 2).
  hasDestination?: boolean;
  // Limpia la selección/viaje en el padre (al borrar el destino en Modo 2).
  onClearSelection?: () => void;
  // Clave externa: al cambiar, el buscador se resetea a idle (para limpieza tras modal "sin ruta").
  resetKey?: number;
  /** false = sin permiso de ubicación: el viaje sale desde la terminal por defecto. */
  hasUserLocation?: boolean;
}

const MAX_RECENT_PLACES = 5;

// --- Bottom sheet: arrastre y snapping (estilo Waze / Google Maps) ---
// Los snap points NO son offsets mágicos: se derivan de la altura real del sheet
// y de cuánto contenido queremos dejar visible en cada estado (ver getSnapPoints).
const DRAG_ACTIVATION_THRESHOLD = 10; // px verticales para que el gesto tome el control (no roba taps)
const DRAG_OVERSHOOT = 48; // px que se permite arrastrar más allá de los límites
const DRAG_RESISTANCE = 0.35; // resistencia elástica al pasarse de rango
const VELOCITY_PROJECTION = 0.12; // s; proyecta la posición final según la velocidad al soltar
const SPRING_CONFIG = {
  useNativeDriver: false,
  damping: 30,
  stiffness: 240,
  mass: 0.9,
  restDisplacementThreshold: 0.4,
  restSpeedThreshold: 0.4,
} as const;

type SearchMode = 'destination' | 'routes';
type PanelState = 'idle' | 'searching' | 'results' | 'no_results' | 'error';

// Estados del bottom sheet. `partial` es el estado de reposo por defecto.
type SheetState = 'expanded' | 'partial' | 'hidden';

interface SnapPoints {
  expanded: number;
  partial: number;
  hidden: number;
}

// translateY del sheet para cada estado. 0 = totalmente arriba (expandido);
// valores mayores empujan el panel hacia abajo dejando ver menos contenido.
function getSnapPoints(
  sheetHeight: number,
  partialVisibleHeight: number,
  hiddenPeekHeight: number
): SnapPoints {
  const expanded = 0;
  const hidden = Math.max(1, Math.round(sheetHeight - hiddenPeekHeight));
  const partialRaw = Math.round(sheetHeight - partialVisibleHeight);
  // Garantiza expanded < partial < hidden para snapping e interpolaciones estables.
  const partial = Math.min(hidden - 1, Math.max(expanded + 1, partialRaw));
  return { expanded, partial, hidden };
}

// Mantiene un valor dentro del rango arrastrable [expanded, hidden].
function clampOffset(value: number, snapPoints: SnapPoints): number {
  return Math.min(snapPoints.hidden, Math.max(snapPoints.expanded, value));
}

// Decide el snap más cercano combinando la posición final proyectada con la velocidad,
// de modo que un flick rápido pueda saltar de estado y un arrastre lento caiga en el vecino.
function getClosestSnapState(
  position: number,
  velocityY: number,
  snapPoints: SnapPoints
): SheetState {
  const projected = position + velocityY * VELOCITY_PROJECTION;
  const entries: Array<[SheetState, number]> = [
    ['expanded', snapPoints.expanded],
    ['partial', snapPoints.partial],
    ['hidden', snapPoints.hidden],
  ];
  let best = entries[0];
  for (const entry of entries) {
    if (Math.abs(entry[1] - projected) < Math.abs(best[1] - projected)) {
      best = entry;
    }
  }
  return best[0];
}

function parseCoordinateString(value?: string | null) {
  if (!value) {
    return null;
  }

  const [latitudeText, longitudeText] = value.split(',');
  const latitude = Number(latitudeText);
  const longitude = Number(longitudeText);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  return { latitude, longitude };
}

const GooglePlacesSearchInteractive: React.FC<GooglePlacesSearchProps> = ({
  onPlaceSelect,
  onRouteSelect,
  onDestinationResolved,
  selectionTarget = 'destination',
  onSelectionTargetChange,
  placeholder,
  countryCode = 'PA',
  location = '8.4333,-82.4333',
  radius = 50000,
  onSearchStateChange,
  mapInteracting = false,
  originLabel = null,
  hasDestination = false,
  onClearSelection,
  resetKey,
  hasUserLocation = true,
}) => {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isSmallPhone, isLandscape, isDesktop } = useResponsiveLayout();
  const { theme, t } = useSettings();
  const colors = getTheme(theme === 'dark');
  const isDark = theme === 'dark';
  const fallbackOrigin = parseCoordinateString(location);
  const { profile, isAnonymous } = useAuth();
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const passengerId = !isAnonymous && profile?.uid ? profile.uid : null;
  const controller = useSearchController({ fallbackOrigin, deviceId, passengerId });

  useEffect(() => {
    void getDeviceId().then(setDeviceId);
  }, []);

  const [query, setQuery] = useState('');
  const [predictions, setPredictions] = useState<Place[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sheetState, setSheetState] = useState<SheetState>('partial');
  const [panelMode, setPanelMode] = useState<SearchMode>('destination');
  const [recentPlaces, setRecentPlaces] = useState<RecentPlace[]>([]);
  const [panelState, setPanelState] = useState<PanelState>('idle');
  // Rutas: catálogo para explorar (query vacía) y ruta actualmente seleccionada.
  const [allRoutes, setAllRoutes] = useState<RouteSearchResult[]>([]);
  const [routesLoading, setRoutesLoading] = useState(false);
  const [routesFailed, setRoutesFailed] = useState(false);
  // Repite la última operación fallida (búsqueda o resolución de destino) desde "Reintentar".
  const retryRef = useRef<() => void>(() => {});
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);

  const textInputRef = useRef<TextInput>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Secuencia de búsqueda: al escribir rápido, una respuesta lenta antigua no debe sobrescribir
  // los resultados de una búsqueda más reciente. Solo se pinta la respuesta cuyo id sigue vigente.
  const searchSeqRef = useRef(0);
  // Espejo del estado para leerlo dentro de callbacks de gesto sin cierres obsoletos.
  const sheetStateRef = useRef<SheetState>('partial');

  // Altura total del sheet y altura visible deseada en cada estado.
  // Los snap points se derivan de estos valores, no de constantes sueltas.
  // Dejamos un espacio superior (mapa visible) para que el panel expandido no toque
  // el borde de la pantalla y siga siendo cómodo de arrastrar.
  const expandedTopGap = Math.max(insets.top + 24, isLandscape ? 32 : 88);
  const sheetHeight = Math.max(260, Math.floor(windowHeight - expandedTopGap));
  // Las alturas visibles viven en `searchSheetMetrics` porque los overlays del mapa se anclan
  // encima del sheet y necesitan exactamente estas cifras.
  const sheetLayout = { isDesktop, isLandscape, isSmallPhone };
  const partialVisibleHeight = getSearchSheetPartialHeight(sheetLayout);
  const hiddenPeekHeight = getSearchSheetPeekHeight(sheetLayout);

  const snapPoints = useMemo(
    () => getSnapPoints(sheetHeight, partialVisibleHeight, hiddenPeekHeight),
    [sheetHeight, partialVisibleHeight, hiddenPeekHeight]
  );

  // Valor animado del desplazamiento vertical, inicializado en `partial` (sin parpadeo).
  const translateYRef = useRef<Animated.Value | null>(null);
  if (translateYRef.current === null) {
    translateYRef.current = new Animated.Value(snapPoints.partial);
  }
  const translateY = translateYRef.current;

  const routeResults = controller.routeResults;

  const forceDismissKeyboard = useCallback(() => {
    Keyboard.dismiss();
    if (textInputRef.current) {
      try {
        textInputRef.current.blur();
      } catch {
        // noop
      }
    }
  }, []);

  const loadRecentPlaces = useCallback(async () => {
    try {
      const stored = await AsyncStorage.getItem(RECENT_PLACES_KEY);
      if (stored) {
        setRecentPlaces(JSON.parse(stored));
      }
    } catch (error) {
      console.error('Error loading recent places:', error);
    }
  }, []);

  const saveRecentPlace = useCallback(async (place: RecentPlace) => {
    try {
      const existing = recentPlaces.filter((item) => item.place_id !== place.place_id);
      const newRecents = [place, ...existing].slice(0, MAX_RECENT_PLACES);
      setRecentPlaces(newRecents);
      await AsyncStorage.setItem(RECENT_PLACES_KEY, JSON.stringify(newRecents));
    } catch (error) {
      console.error('Error saving recent place:', error);
    }
  }, [recentPlaces]);

  useEffect(() => {
    void loadRecentPlaces();
  }, [loadRecentPlaces]);

  // Anima el sheet hasta un valor absoluto de translateY con un muelle suave (sensación móvil).
  const springTo = useCallback(
    (toValue: number) => {
      translateY.flattenOffset();
      Animated.spring(translateY, { toValue, ...SPRING_CONFIG }).start();
    },
    [translateY]
  );

  // Único punto de cambio de estado: actualiza estado + ref y anima al snap correspondiente.
  const goToState = useCallback(
    (next: SheetState) => {
      sheetStateRef.current = next;
      setSheetState(next);
      if (next === 'hidden') {
        forceDismissKeyboard();
      }
      springTo(snapPoints[next]);
    },
    [snapPoints, forceDismissKeyboard, springTo]
  );

  const setToExpandedState = useCallback(() => goToState('expanded'), [goToState]);
  // Tras seleccionar un resultado se deja el panel en reposo (parcial), no oculto, para que el
  // usuario siga viendo el resumen del viaje (ruta, paradas) junto al mapa.
  const setToPartialState = useCallback(() => goToState('partial'), [goToState]);

  // Auto-ocultamiento estilo Waze: al arrastrar el mapa el sheet se colapsa a peek y reaparece al
  // soltar. Recordamos el estado previo para restaurarlo, y solo si el colapso lo causó el mapa
  // (no un gesto manual del usuario sobre el sheet).
  const autoCollapsedFromRef = useRef<SheetState | null>(null);
  useEffect(() => {
    if (mapInteracting) {
      if (sheetStateRef.current !== 'hidden' && autoCollapsedFromRef.current === null) {
        autoCollapsedFromRef.current = sheetStateRef.current;
        goToState('hidden');
      }
    } else if (autoCollapsedFromRef.current !== null) {
      const restoreTo = autoCollapsedFromRef.current;
      autoCollapsedFromRef.current = null;
      goToState(restoreTo);
    }
  }, [mapInteracting, goToState]);

  // Reposiciona SIN salto cuando cambian las dimensiones (p. ej. al rotar el dispositivo).
  // No re-anima en cambios de estado: de eso se encarga goToState.
  useEffect(() => {
    translateY.setValue(snapPoints[sheetStateRef.current]);
  }, [snapPoints, translateY]);

  // Mantiene el contrato externo previo ('neutral' equivale a nuestro estado 'partial').
  useEffect(() => {
    const mapped = sheetState === 'partial' ? 'neutral' : sheetState;
    onSearchStateChange?.(mapped);
  }, [sheetState, onSearchStateChange]);

  useEffect(() => {
    if (sheetState === 'hidden') {
      requestAnimationFrame(() => forceDismissKeyboard());
    }
  }, [forceDismissKeyboard, sheetState]);

  // Carga el catálogo de rutas disponibles para explorarlas sin necesidad de escribir.
  const loadAllRoutes = useCallback(async () => {
    setRoutesLoading(true);
    setRoutesFailed(false);
    try {
      const routes = await controller.listTransportRoutes();
      setAllRoutes(routes);
    } catch (error) {
      console.error('Error loading transport routes:', error);
      setRoutesFailed(true);
    } finally {
      setRoutesLoading(false);
    }
  }, [controller]);

  useEffect(() => {
    if (panelMode === 'routes' && allRoutes.length === 0 && !routesLoading && !routesFailed) {
      void loadAllRoutes();
    }
  }, [panelMode, allRoutes.length, routesLoading, routesFailed, loadAllRoutes]);

  // Mientras se arrastra, el dedo escribe directamente en translateY (offset fijado en BEGAN).
  const onGestureEvent = useMemo(
    () => Animated.event([{ nativeEvent: { translationY: translateY } }], { useNativeDriver: false }),
    [translateY]
  );

  const onHandlerStateChange = useCallback(
    (event: any) => {
      const { state, oldState, translationY, velocityY } = event.nativeEvent;

      // Al iniciar, fijamos el offset en la posición de reposo actual para arrastrar sin salto.
      if (state === State.BEGAN) {
        translateY.stopAnimation();
        translateY.setOffset(snapPoints[sheetStateRef.current]);
        translateY.setValue(0);
        return;
      }

      if (oldState !== State.ACTIVE) {
        return;
      }

      // Al soltar: posición real = reposo + desplazamiento; el snap se decide por posición + velocidad.
      translateY.flattenOffset();
      const position = clampOffset(snapPoints[sheetStateRef.current] + translationY, snapPoints);
      const next = getClosestSnapState(position, velocityY, snapPoints);
      goToState(next);
    },
    [snapPoints, goToState, translateY]
  );

  // Tap en el handle: alterna entre expandido y parcial (atajo accesible).
  const handleDragBarPress = useCallback(() => {
    goToState(sheetStateRef.current === 'expanded' ? 'partial' : 'expanded');
  }, [goToState]);

  const handleInputChange = useCallback((text: string) => {
    setQuery(text);

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    const trimmed = text.trim();

    // Toda tecla invalida la respuesta pendiente anterior: solo la última búsqueda pinta resultados.
    const seq = (searchSeqRef.current += 1);
    retryRef.current = () => handleInputChange(text);

    if (panelMode === 'routes') {
      // Query corta: se limpia la búsqueda y se vuelve a mostrar el catálogo de rutas.
      if (trimmed.length < 2) {
        controller.clearRouteResults();
        setPanelState('idle');
        return;
      }

      setPanelState('searching');
      timeoutRef.current = setTimeout(() => {
        void controller
          .searchRoutes(trimmed)
          .then((results) => {
            if (seq !== searchSeqRef.current) return;
            setPanelState(results.length > 0 ? 'results' : 'no_results');
          })
          .catch((error) => {
            if (seq !== searchSeqRef.current) return;
            console.error('Error searching routes:', error);
            setPanelState('error');
          });
      }, 300);
      return;
    }

    // Modo destino: autocompletado de lugares (mínimo 3 caracteres).
    if (trimmed.length < 3) {
      setPredictions([]);
      setPanelState('idle');
      return;
    }

    setPanelState('searching');
    timeoutRef.current = setTimeout(() => {
      void searchPlaces({
        query: trimmed,
        countryCode,
        location,
        radius,
      })
        .then((results) => {
          // Descarta respuestas obsoletas: si el usuario siguió escribiendo, esta ya no es la vigente.
          if (seq !== searchSeqRef.current) return;
          setPredictions(results);
          setPanelState(results.length > 0 ? 'results' : 'no_results');
        })
        .catch((error) => {
          if (seq !== searchSeqRef.current) return;
          console.error('Error fetching places from backend:', error);
          setPredictions([]);
          setPanelState('error');
        });
    }, 300);
  }, [controller, countryCode, location, panelMode, radius]);

  const clearSearch = useCallback(() => {
    // Invalida cualquier respuesta de búsqueda aún en vuelo para que no repinte tras limpiar.
    searchSeqRef.current += 1;
    setQuery('');
    setPredictions([]);
    setPanelState('idle');
    controller.clearRouteResults();
    controller.clearDestinationResults();
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    // Borrar el destino en Modo 2 vuelve a Modo 1 y limpia el viaje (origen tocado, trazado).
    if (selectionTarget === 'origin') {
      onClearSelection?.();
      onSelectionTargetChange?.('destination');
    }
  }, [controller, selectionTarget, onClearSelection, onSelectionTargetChange]);

  // Reset externo: cuando el padre cambia `resetKey` (p. ej. al cerrar el modal "sin ruta"),
  // se limpia todo el estado interno del buscador para dejarlo listo para una nueva búsqueda.
  useEffect(() => {
    if (resetKey !== undefined && resetKey > 0) {
      setQuery('');
      setPredictions([]);
      setPanelState('idle');
      setSelectedRouteId(null);
      controller.clearRouteResults();
      controller.clearDestinationResults();
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    }
  }, [resetKey]);  // solo resetKey — controller cambia en cada render y causaba loop


  const handleModeChange = useCallback((mode: SearchMode) => {
    // Cambiar de pestaña descarta respuestas pendientes de la pestaña anterior.
    searchSeqRef.current += 1;
    setPanelMode(mode);
    setQuery('');
    setPredictions([]);
    setSelectedRouteId(null);
    setPanelState('idle');
    controller.setMode(mode);
    controller.clearRouteResults();
    controller.clearDestinationResults();
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    // Cambiar de pestaña restablece el origen a GPS (Modo 1): el sub-toggle Modo 1/2 vive dentro
    // de "Destino" y no debe arrastrar el estado 'origin' entre pestañas.
    onSelectionTargetChange?.('destination');
    // Al abrir Rutas, se expande el panel para dejar ver el catálogo.
    if (mode === 'routes') {
      setToExpandedState();
    }
  }, [controller, setToExpandedState, onSelectionTargetChange]);

  const selectDestinationPlace = useCallback(async (place: Place) => {
    setIsLoading(true);
    setPanelState('searching');
    retryRef.current = () => void selectDestinationPlace(place);
    try {
      const result = await getPlaceDetails(place.place_id);
      if (!result?.geometry?.location) {
        setPanelState('error');
        return;
      }

      const selectedPlace = {
        ...place,
        latitude: result.geometry.location.lat,
        longitude: result.geometry.location.lng,
      };

      await saveRecentPlace({
        ...selectedPlace,
        timestamp: Date.now(),
      });

      onPlaceSelect(selectedPlace);
      const destinationCoordinate = { latitude: selectedPlace.latitude, longitude: selectedPlace.longitude };
      controller.setDestination(destinationCoordinate, selectedPlace.structured_formatting.main_text);
      const suggestion = await controller.resolveDestinationForPlace(
        destinationCoordinate,
        selectedPlace.structured_formatting.main_text
      );
      // Siempre notificamos al padre, haya ruta o no: así puede limpiar estado previo
      // y mostrar el modal de "sin ruta" cuando corresponda.
      onDestinationResolved?.({ place: selectedPlace, suggestion: suggestion ?? null });
      setQuery(place.structured_formatting.main_text);
      setPredictions([]);
      setPanelState(suggestion ? 'results' : 'no_results');
      // Reposo parcial: mantiene visible el resumen del viaje sobre el mapa.
      forceDismissKeyboard();
      setToPartialState();
    } catch (error) {
      console.error('Error fetching place details from backend:', error);
      setPanelState('error');
    } finally {
      setIsLoading(false);
    }
  }, [controller, onDestinationResolved, onPlaceSelect, saveRecentPlace, setToPartialState, forceDismissKeyboard]);

  const handleRoutePress = useCallback((route: RouteSearchResult) => {
    onRouteSelect?.(route);
    setSelectedRouteId(route.route.id);
    setPanelState('results');
    // Reposo parcial: prioriza el recorrido en el mapa sin ocultar el resumen.
    forceDismissKeyboard();
    setToPartialState();
  }, [onRouteSelect, setToPartialState, forceDismissKeyboard]);

  const renderPrediction = ({ item }: { item: Place }) => (
    <TouchableOpacity
      style={[styles.predictionItem, { backgroundColor: colors.white, borderBottomColor: colors.gray200 }]}
      onPress={() => void selectDestinationPlace(item)}
      activeOpacity={0.7}
    >
      <View style={styles.predictionContent}>
        <Ionicons
          name="location-outline"
          size={20}
          color={colors.gray500}
          style={styles.locationIcon}
          accessibilityLabel={t('map.locationIconLabel')}
        />
        <View style={styles.textContent}>
          <Text style={[styles.mainText, { color: colors.gray800 }]} numberOfLines={1}>
            {item.structured_formatting.main_text}
          </Text>
          <Text style={[styles.secondaryText, { color: colors.gray600 }]} numberOfLines={1}>
            {item.structured_formatting.secondary_text}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderRoute = ({ item }: { item: RouteSearchResult }) => {
    const isSelected = item.route.id === selectedRouteId;
    const stopCount = item.routeStops.length;
    return (
      <TouchableOpacity
        style={[
          styles.predictionItem,
          {
            backgroundColor: isSelected ? colors.primary + '14' : colors.white,
            borderBottomColor: colors.gray200,
          },
        ]}
        onPress={() => handleRoutePress(item)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={translate('system.routeLabel', { name: item.route.name })}
        accessibilityHint={translate('system.routeHint')}
        accessibilityState={{ selected: isSelected }}
      >
        <View style={[styles.predictionContent, styles.routeContent]}>
          <View
            style={[
              styles.routeIconWrap,
              { backgroundColor: isSelected ? colors.primary : colors.primary + '18' },
            ]}
          >
            <Ionicons name="bus" size={16} color={isSelected ? colors.onPrimary : colors.primaryText} />
          </View>
          <View style={styles.textContent}>
            <Text style={[styles.mainText, { color: colors.gray800 }]} numberOfLines={1}>
              {item.route.name}
            </Text>
            <Text style={[styles.secondaryText, { color: colors.gray600 }]} numberOfLines={1}>
              {item.route.originTerminalName} → {item.route.destinationTerminalName}
            </Text>
            {stopCount > 0 && (
              <Text style={[styles.routeMetaText, { color: colors.gray500 }]} numberOfLines={1}>
                {stopCount} {stopCount === 1 ? t('map.stopSingular') : t('map.stopPlural')}
              </Text>
            )}
          </View>
          <Ionicons
            name={isSelected ? 'checkmark-circle' : 'chevron-forward'}
            size={20}
            color={isSelected ? colors.primaryText : colors.gray400}
            style={styles.routeTrailingIcon}
          />
        </View>
      </TouchableOpacity>
    );
  };

  const renderRecentPlace = (item: RecentPlace) => (
    <TouchableOpacity
      key={item.place_id}
      style={[styles.predictionItem, { backgroundColor: colors.white, borderBottomColor: colors.gray200 }]}
      onPress={() => {
        void selectDestinationPlace(item);
      }}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={t('map.selectPlace').replace('{place}', item.structured_formatting.main_text)}
      accessibilityHint={t('map.recentPlace')}
    >
      <View style={styles.predictionContent}>
        <Ionicons
          name="time-outline"
          size={20}
          color={colors.gray500}
          style={styles.locationIcon}
          accessibilityLabel={t('map.recentPlace')}
        />
        <View style={styles.textContent}>
          <Text style={[styles.mainText, { color: colors.gray800 }]} numberOfLines={1}>
            {item.structured_formatting.main_text}
          </Text>
          <Text style={[styles.secondaryText, { color: colors.gray600 }]} numberOfLines={1}>
            {item.structured_formatting.secondary_text}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  // Modo 1 = origen GPS (selectionTarget 'destination'); Modo 2 = origen por tap ('origin').
  const isPickOriginMode = selectionTarget === 'origin';

  // Placeholder dinámico según pestaña y modo.
  const resolvedPlaceholder =
    panelMode === 'routes'
      ? t('map.searchRoutePlaceholder')
      : placeholder ?? t('map.whereTo');

  // Subtítulo bajo el toggle: en Modo 2 muestra la dirección del origen tocado.
  const modeSubtitle = isPickOriginMode
    ? hasDestination
      ? originLabel
        ? `${t('map.originPrefix')}: ${originLabel}`
        : t('map.mode2Hint')
      : t('map.mode2NeedDestination')
    : t('map.mode1Hint');

  // Caminata solo cuando de verdad hace falta: si el bus aborda/deja al pasajero prácticamente
  // sobre su origen o destino (dentro del radio de "misma calle"), no se muestra tramo a pie.
  const suggestion = controller.destinationSuggestion;
  // Origen: radio de "misma calle" (45 m); el bus puede recoger al pasajero cerca de su punto.
  const needsOriginWalk = suggestion ? suggestion.originDistanceMeters > SAME_STREET_RADIUS_METERS : false;
  // Los buses SOLO paran en paradas: la bajada es SIEMPRE la parada elegida por el servicio (igual
  // que el trazo del mapa, que se engancha a esa parada). La caminata final va parada→destino.
  const finalWalkMeters = suggestion ? suggestion.destinationStopDistanceMeters : 0;
  const needsDestinationWalk = suggestion ? finalWalkMeters > DESTINATION_RADIUS_METERS : false;
  // Si tras bajarse en la parada aún queda tramo a pie, se rotula "Bájate cerca de {parada}"; si la
  // parada cae prácticamente sobre el destino, basta con el nombre de la parada.
  const showGetOffNearStop = needsDestinationWalk;

  // Rutas: con query útil se muestran resultados filtrados; sin ella, el catálogo completo.
  const isRouteQueryActive = panelMode === 'routes' && query.trim().length >= 2;
  const routesToDisplay = isRouteQueryActive ? routeResults : allRoutes;

  const summaryMessage =
    panelMode === 'routes'
      ? selectedRouteId
        ? t('map.routeSelectedSummary')
        : t('map.exploreRoutesSummary')
      : controller.destinationSuggestion
        ? controller.destinationSuggestion.explanation
        : t('map.selectDestinationSummary');

  // Resistencia elástica: 1:1 dentro de rango, con muelle blando al pasarse de los límites.
  const clampedTranslateY = translateY.interpolate({
    inputRange: [
      snapPoints.expanded - DRAG_OVERSHOOT,
      snapPoints.expanded,
      snapPoints.hidden,
      snapPoints.hidden + DRAG_OVERSHOOT,
    ],
    outputRange: [
      snapPoints.expanded - DRAG_OVERSHOOT * DRAG_RESISTANCE,
      snapPoints.expanded,
      snapPoints.hidden,
      snapPoints.hidden + DRAG_OVERSHOOT * DRAG_RESISTANCE,
    ],
    extrapolate: 'clamp',
  });
  // El contenido se desvanece al contraer para reforzar la jerarquía entre estados.
  const contentOpacity = translateY.interpolate({
    inputRange: [snapPoints.expanded, snapPoints.partial, snapPoints.hidden],
    outputRange: [1, 0.4, 0],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          height: sheetHeight,
          transform: [{ translateY: clampedTranslateY }],
          backgroundColor: colors.white,
          paddingBottom: insets.bottom > 0 ? Math.max(6, insets.bottom - 2) : 0,
        },
      ]}
    >
      {/* Zona de arrastre: handle + tabs + input. Arrastrar aquí mueve el sheet;
          la lista de resultados queda fuera para no chocar con su scroll interno. */}
      <PanGestureHandler
        onGestureEvent={onGestureEvent}
        onHandlerStateChange={onHandlerStateChange}
        activeOffsetY={[-DRAG_ACTIVATION_THRESHOLD, DRAG_ACTIVATION_THRESHOLD]}
      >
        <Animated.View>
          <TouchableOpacity
            style={styles.dragHandle}
            onPress={handleDragBarPress}
            activeOpacity={0.5}
            hitSlop={{ top: 10, bottom: 10, left: 20, right: 20 }}
            accessibilityRole="button"
            accessibilityLabel={t('map.adjustPanelLabel')}
            accessibilityHint={t('map.adjustPanelHint')}
          >
            <View style={[styles.dragIndicator, { backgroundColor: colors.gray300 }]} />
          </TouchableOpacity>

        <View style={styles.searchContainer}>
          <View style={[styles.modeTabs, { backgroundColor: colors.surfaceAlt }]}>
            <TouchableOpacity
              style={[
                styles.modeTab,
                {
                  backgroundColor: panelMode === 'destination' ? colors.primary : 'transparent',
                  borderColor: 'transparent',
                },
              ]}
              onPress={() => handleModeChange('destination')}
            >
              <Text style={[styles.modeTabText, { color: panelMode === 'destination' ? colors.onPrimary : colors.gray700 }]}>
                {t('map.tabDestination')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.modeTab,
                {
                  backgroundColor: panelMode === 'routes' ? colors.primary : 'transparent',
                  borderColor: 'transparent',
                },
              ]}
              onPress={() => handleModeChange('routes')}
            >
              <Text style={[styles.modeTabText, { color: panelMode === 'routes' ? colors.onPrimary : colors.gray700 }]}>
                {t('map.tabRoutes')}
              </Text>
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.inputWrapper,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons
              name="search"
              size={20}
              color={colors.gray500}
              style={styles.searchIcon}
              accessibilityLabel={t('map.searchIconLabel')}
            />
            <TextInput
              ref={textInputRef}
              style={[styles.textInput, { color: colors.gray800 }]}
              value={query}
              onChangeText={handleInputChange}
              placeholder={resolvedPlaceholder}
              placeholderTextColor={colors.gray400}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="search"
              onFocus={setToExpandedState}
              onSubmitEditing={forceDismissKeyboard}
              accessibilityLabel={panelMode === 'destination' ? t('map.tabDestination') : t('map.tabRoutes')}
              accessibilityHint={t('map.searchAccessibilityHint')}
              blurOnSubmit={false}
            />
            {(query.length > 0 || isLoading) && (
              <TouchableOpacity
                onPress={clearSearch}
                style={styles.clearButton}
                disabled={isLoading}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityHint={t('map.clearSearch')}
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color={colors.gray500} />
                ) : (
                  <Ionicons name="close-circle" size={20} color={colors.gray500} accessibilityLabel={t('map.clearSearch')} />
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>
        </Animated.View>
      </PanGestureHandler>

      {/* Contenido: se desvanece/clip al contraer y no interfiere con el drag del sheet. */}
      <Animated.View
        style={[styles.expandedArea, { opacity: contentOpacity }]}
        pointerEvents={sheetState === 'hidden' ? 'none' : 'auto'}
      >
        <View style={styles.summaryStrip}>
          <Text style={[styles.summaryText, { color: colors.gray700 }]} numberOfLines={2}>
            {summaryMessage}
          </Text>
        </View>

        {panelMode === 'destination' && (
          <View style={[styles.routeSetupCard, { backgroundColor: colors.gray100, borderColor: colors.gray200 }]}>
            {/* Simplificado: origen siempre GPS. El Modo 2 (elegir en mapa) se oculta hasta tener UX completa. */}
            <View style={styles.originInfoRow}>
              <Ionicons name="navigate" size={14} color={colors.primaryText} />
              <Text style={[styles.originInfoText, { color: colors.gray700 }]} numberOfLines={1}>
                {hasUserLocation ? t('map.fromCurrentLocation') : t('map.fromDefaultTerminal')}
              </Text>
            </View>
          </View>
        )}

        <View style={styles.expandedContent}>
          {panelState === 'searching' && (
            <View style={styles.centerState}>
              <ActivityIndicator size="small" color={colors.primaryText} />
              <Text style={[styles.centerStateText, { color: colors.gray600 }]}>{t('map.searching')}</Text>
            </View>
          )}

          {panelState === 'error' && (
            <View style={styles.centerState}>
              <Ionicons name="alert-circle-outline" size={22} color={colors.gray500} />
              <Text style={[styles.centerStateText, { color: colors.gray600 }]}>{t('map.searchError')}</Text>
              <TouchableOpacity onPress={() => retryRef.current()} accessibilityRole="button" hitSlop={10}>
                <Text style={[styles.centerStateText, { color: colors.primaryText, fontWeight: '700' }]}>
                  {t('common.retry')}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {panelState !== 'searching' && panelState !== 'error' && panelMode === 'destination' && (
            <>
              {controller.destinationSuggestion && (
                <View style={[styles.resultCard, { backgroundColor: colors.gray100, borderColor: colors.gray200 }]}>
                  <View style={styles.resultCardHeader}>
                    <View style={styles.resultCardIconWrap}>
                      <Ionicons name="bus-outline" size={18} color={colors.onPrimary} />
                    </View>
                    <View style={styles.resultCardHeaderText}>
                      <Text style={[styles.resultCardTitle, { color: colors.gray900 }]}>{t('map.suggestedRoute')}</Text>
                      <Text style={[styles.resultCardSubtitle, { color: colors.gray600 }]} numberOfLines={1}>
                        {controller.destinationSuggestion.legs.map((leg) => leg.route.name).join(' → ')}
                      </Text>
                    </View>
                    <View style={[styles.resultCardBadge, { backgroundColor: colors.primary + '18' }]}>
                      <Text style={[styles.resultCardBadgeText, { color: colors.primaryText }]}>
                        {Math.max(1, Math.round(controller.destinationSuggestion.approxDurationSeconds / 60))} min
                      </Text>
                    </View>
                  </View>

                  <View style={styles.resultCardPoints}>
                    <View style={styles.resultPointRow}>
                      <View style={[styles.resultPointDot, { backgroundColor: colors.primary }]} />
                      <View style={styles.resultPointTextBlock}>
                        <Text style={[styles.resultPointLabel, { color: colors.gray600 }]}>{t('map.origin')}</Text>
                        <Text style={[styles.resultPointValue, { color: colors.gray800 }]} numberOfLines={2}>
                          {controller.selection.originLabel ??
                            (hasUserLocation ? t('map.currentLocationShort') : t('map.defaultOriginName'))}
                        </Text>
                        <Text style={[styles.resultPointMeta, { color: colors.gray600 }]} numberOfLines={1}>
                          {controller.destinationSuggestion.originStop.name}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.resultPointDivider} />

                    <View style={styles.resultPointRow}>
                      <View style={[styles.resultPointDot, { backgroundColor: colors.error }]} />
                      <View style={styles.resultPointTextBlock}>
                        <Text style={[styles.resultPointLabel, { color: colors.gray600 }]}>{t('map.destination')}</Text>
                        <Text style={[styles.resultPointValue, { color: colors.gray800 }]} numberOfLines={2}>
                          {controller.selection.destinationLabel ?? t('map.selectedDestination')}
                        </Text>
                        <Text style={[styles.resultPointMeta, { color: colors.gray600 }]} numberOfLines={1}>
                          {controller.destinationSuggestion.alightPoint
                            ? t('map.getOffOnRoute')
                            : showGetOffNearStop
                            ? t('map.getOffNear').replace('{stop}', controller.destinationSuggestion.destinationStop.name)
                            : controller.destinationSuggestion.destinationStop.name}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.resultCardFooter}>
                    {needsOriginWalk && (
                      <View style={styles.resultStatPill}>
                        <Ionicons name="walk-outline" size={14} color={colors.gray700} />
                        <Text style={[styles.resultStatText, { color: colors.gray700 }]}>{t('map.walkToStop')}</Text>
                      </View>
                    )}
                    {needsDestinationWalk && (
                      <View style={styles.resultStatPill}>
                        <Ionicons name="walk-outline" size={14} color={colors.gray700} />
                        <Text style={[styles.resultStatText, { color: colors.gray700 }]}>
                          {t('map.walkToDestination')}
                        </Text>
                      </View>
                    )}
                    {!needsOriginWalk && !needsDestinationWalk && (
                      <View style={styles.resultStatPill}>
                        <Ionicons name="checkmark-circle-outline" size={14} color="#34A853" />
                        <Text style={[styles.resultStatText, { color: colors.gray700 }]}>{t('map.noWalkNeeded')}</Text>
                      </View>
                    )}
                    {controller.destinationSuggestion.transferCount > 0 && (
                      <View style={styles.resultStatPill}>
                        <Ionicons name="swap-horizontal-outline" size={14} color={colors.gray700} />
                        <Text style={[styles.resultStatText, { color: colors.gray700 }]}>
                          {t('map.transferCount').replace('{count}', String(controller.destinationSuggestion.transferCount))}
                        </Text>
                      </View>
                    )}
                    <View style={styles.resultStatPill}>
                      <Ionicons name="map-outline" size={14} color={colors.gray700} />
                      <Text style={[styles.resultStatText, { color: colors.gray700 }]}>
                        {t('map.approxDistance').replace(
                          '{km}',
                          String(Math.max(1, Math.round((controller.destinationSuggestion.approxDistanceMeters / 1000) * 10) / 10))
                        )}
                      </Text>
                    </View>
                  </View>
                </View>
              )}

              {panelState === 'no_results' && predictions.length === 0 && query.trim().length > 0 && !controller.destinationSuggestion ? (
                <View style={styles.centerState}>
                  <Ionicons name="bus-outline" size={22} color={colors.gray500} />
                  <Text style={[styles.centerStateText, { color: colors.gray600 }]}>{t('map.noRouteFound')}</Text>
                </View>
              ) : predictions.length > 0 ? (
                <View style={styles.resultsSection}>
                  <FlatList
                    data={predictions}
                    renderItem={renderPrediction}
                    keyExtractor={(item) => item.place_id}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    maxToRenderPerBatch={10}
                    windowSize={10}
                  />
                </View>
              ) : recentPlaces.length > 0 ? (
                <View style={[styles.section, { flex: 1 }]}> 
                  <Text style={[styles.sectionTitle, { color: colors.gray700 }]}>{t('map.recentPlaces')}</Text>
                  <ScrollView
                    style={{ flex: 1 }}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    bounces={false}
                    overScrollMode="never"
                    alwaysBounceVertical={false}
                  >
                    {recentPlaces.map(renderRecentPlace)}
                  </ScrollView>
                </View>
              ) : (
                <View style={styles.centerState}>
                  <Ionicons name="compass-outline" size={22} color={colors.gray500} />
                  <Text style={[styles.centerStateText, { color: colors.gray600 }]}>{t('map.typeDestination')}</Text>
                </View>
              )}
            </>
          )}

          {panelState !== 'searching' && panelState !== 'error' && panelMode === 'routes' && (
            <>
              {routesLoading && routesToDisplay.length === 0 ? (
                <View style={styles.centerState}>
                  <ActivityIndicator size="small" color={colors.primaryText} />
                  <Text style={[styles.centerStateText, { color: colors.gray600 }]}>{t('map.loadingRoutes')}</Text>
                </View>
              ) : routesFailed && routesToDisplay.length === 0 ? (
                <View style={styles.centerState}>
                  <Ionicons name="cloud-offline-outline" size={22} color={colors.gray500} />
                  <Text style={[styles.centerStateText, { color: colors.gray600 }]}>{t('common.loadErrorHint')}</Text>
                  <TouchableOpacity onPress={() => void loadAllRoutes()} accessibilityRole="button" hitSlop={10}>
                    <Text style={[styles.centerStateText, { color: colors.primaryText, fontWeight: '700' }]}>
                      {t('common.retry')}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : routesToDisplay.length > 0 ? (
                <View style={styles.resultsSection}>
                  <Text style={[styles.sectionTitle, { color: colors.gray700 }]}>
                    {isRouteQueryActive ? t('map.results') : t('map.availableRoutesTitle')}
                  </Text>
                  <FlatList
                    data={routesToDisplay}
                    renderItem={renderRoute}
                    keyExtractor={(item) => item.route.id}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    maxToRenderPerBatch={10}
                    windowSize={10}
                  />
                </View>
              ) : (
                <View style={styles.centerState}>
                  <Ionicons name="bus-outline" size={22} color={colors.gray500} />
                  <Text style={[styles.centerStateText, { color: colors.gray600 }]}>
                    {isRouteQueryActive
                      ? t('map.noRoutesForQuery').replace('{query}', query.trim())
                      : t('map.typeRoute')}
                  </Text>
                </View>
              )}
            </>
          )}
        </View>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 500,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    // En tablet y escritorio el panel no ocupa todo el ancho: deja ver el mapa.
    width: '100%',
    maxWidth: 560,
    marginHorizontal: 'auto',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: -3,
    },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 12,
  },
  expandedArea: {
    flex: 1,
  },
  dragHandle: {
    paddingVertical: 16,
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 12,
    marginBottom: 4,
  },
  dragIndicator: {
    width: 50,
    height: 5,
    borderRadius: 2,
    opacity: 0.5,
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  routeSetupCard: {
    marginHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  routeSetupRow: {
    flexDirection: 'row',
    gap: 8,
  },
  originInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  originInfoText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  pointChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pointChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  routeSetupHint: {
    fontSize: 12,
    lineHeight: 16,
  },
  modeTabs: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 18,
  },
  modeTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  modeTabText: {
    fontSize: 14,
    fontWeight: '700',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    height: 52,
  },
  searchIcon: {
    marginRight: 12,
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 12,
  },
  clearButton: {
    padding: 4,
    marginLeft: 8,
  },
  summaryStrip: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  summaryText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  expandedContent: {
    flex: 1,
    paddingTop: 8,
    paddingBottom: 16,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  centerStateText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  resultCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  resultCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  resultCardIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultCardHeaderText: {
    flex: 1,
  },
  resultCardTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  resultCardSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  resultCardBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  resultCardBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  resultCardPoints: {
    gap: 10,
  },
  resultPointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  resultPointDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 4,
  },
  resultPointTextBlock: {
    flex: 1,
  },
  resultPointLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  resultPointValue: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 18,
  },
  resultPointMeta: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  resultPointDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#D1D5DB',
    marginLeft: 22,
    marginVertical: 2,
  },
  resultCardFooter: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  resultStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#FFFFFF',
  },
  resultStatText: {
    fontSize: 12,
    fontWeight: '700',
  },
  resultCardText: {
    fontSize: 13,
    lineHeight: 18,
  },
  resultsSection: {
    flex: 1,
  },
  predictionItem: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  predictionContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  routeContent: {
    alignItems: 'center',
  },
  routeIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  routeMetaText: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  routeTrailingIcon: {
    marginLeft: 8,
  },
  locationIcon: {
    marginTop: 2,
    marginRight: 12,
  },
  textContent: {
    flex: 1,
  },
  mainText: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 2,
  },
  secondaryText: {
    fontSize: 14,
    lineHeight: 18,
  },
});

export default GooglePlacesSearchInteractive;
