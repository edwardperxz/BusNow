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
  Easing,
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
    suggestion: DestinationRouteSuggestion;
  }) => void;
  selectionTarget?: 'origin' | 'destination';
  onSelectionTargetChange?: (target: 'origin' | 'destination') => void;
  placeholder?: string;
  countryCode?: string;
  location?: string;
  radius?: number;
  onSearchStateChange?: (state: 'hidden' | 'neutral' | 'expanded') => void;
}

const RECENT_PLACES_KEY = '@BusNow:recent_places';
const MAX_RECENT_PLACES = 5;

type SearchMode = 'destination' | 'routes';
type PanelState = 'idle' | 'searching' | 'results' | 'no_results' | 'error';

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
  placeholder = '¿A dónde vas?',
  countryCode = 'PA',
  location = '8.4333,-82.4333',
  radius = 50000,
  onSearchStateChange,
}) => {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isSmallPhone, isLandscape, isDesktop } = useResponsiveLayout();
  const { theme } = useSettings();
  const colors = getTheme(theme === 'dark');
  const isDark = theme === 'dark';
  const fallbackOrigin = parseCoordinateString(location);
  const controller = useSearchController({ fallbackOrigin });

  const [query, setQuery] = useState('');
  const [predictions, setPredictions] = useState<Place[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchState, setSearchState] = useState<'hidden' | 'neutral' | 'expanded'>('neutral');
  const [panelMode, setPanelMode] = useState<SearchMode>('destination');
  const [recentPlaces, setRecentPlaces] = useState<RecentPlace[]>([]);
  const [panelState, setPanelState] = useState<PanelState>('idle');

  const textInputRef = useRef<TextInput>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const translateY = useRef(new Animated.Value(0)).current;
  const gestureTranslateY = useRef(new Animated.Value(0)).current;

  const searchHeight = Math.max(260, Math.floor(windowHeight * (isLandscape ? 0.9 : 0.95)));
  const neutralVisibleHeight = isDesktop ? 360 : isLandscape ? (isSmallPhone ? 232 : 248) : isSmallPhone ? 288 : 320;
  const hiddenPeekHeight = isLandscape ? 56 : 60;
  const NEUTRAL_OFFSET = 0;
  const PARTIAL_OFFSET = Math.max(0, searchHeight - neutralVisibleHeight);
  const HIDDEN_OFFSET = Math.max(PARTIAL_OFFSET, searchHeight - hiddenPeekHeight);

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
    translateY.setValue(PARTIAL_OFFSET);
    onSearchStateChange?.('neutral');
  }, [PARTIAL_OFFSET, loadRecentPlaces, onSearchStateChange, translateY]);

  useEffect(() => {
    if (searchState === 'expanded') {
      translateY.setValue(NEUTRAL_OFFSET);
      return;
    }

    if (searchState === 'hidden') {
      translateY.setValue(HIDDEN_OFFSET);
      return;
    }

    translateY.setValue(PARTIAL_OFFSET);
  }, [searchState, translateY, NEUTRAL_OFFSET, PARTIAL_OFFSET, HIDDEN_OFFSET]);

  useEffect(() => {
    onSearchStateChange?.(searchState);
  }, [searchState, onSearchStateChange]);

  useEffect(() => {
    if (searchState === 'hidden') {
      requestAnimationFrame(() => forceDismissKeyboard());
    }
  }, [forceDismissKeyboard, searchState]);

  useEffect(() => {
    setPanelState(controller.state);
  }, [controller.state]);

  const setToHiddenState = useCallback(() => {
    setSearchState('hidden');
    forceDismissKeyboard();
    translateY.stopAnimation();
    Animated.timing(translateY, {
      toValue: HIDDEN_OFFSET,
      duration: 200,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [HIDDEN_OFFSET, forceDismissKeyboard, translateY]);

  const setToNeutralState = useCallback(() => {
    setSearchState('neutral');
    translateY.stopAnimation();
    Animated.timing(translateY, {
      toValue: PARTIAL_OFFSET,
      duration: 220,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [PARTIAL_OFFSET, translateY]);

  const setToExpandedState = useCallback(() => {
    setSearchState('expanded');
    translateY.stopAnimation();
    Animated.timing(translateY, {
      toValue: NEUTRAL_OFFSET,
      duration: 280,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [translateY]);

  const handleDragBarPress = useCallback(() => {
    if (searchState === 'neutral') {
      setToExpandedState();
      return;
    }

    if (searchState === 'expanded') {
      setToHiddenState();
      return;
    }

    setToNeutralState();
  }, [searchState, setToExpandedState, setToHiddenState, setToNeutralState]);

  const onGestureEvent = Animated.event(
    [{ nativeEvent: { translationY: gestureTranslateY } }],
    { useNativeDriver: false }
  );

  const onHandlerStateChange = (event: any) => {
    if (event.nativeEvent.oldState !== State.ACTIVE) {
      return;
    }

    const { translationY, velocityY } = event.nativeEvent;
    gestureTranslateY.setValue(0);

    const movingDown = velocityY > 0 || translationY > 0;
    const movingUp = velocityY < 0 || translationY < 0;
    const speed = Math.abs(velocityY);
    const distance = Math.abs(translationY);
    const medium = speed > 400 || distance > 60;

    if (movingDown) {
      if (searchState === 'expanded') {
        setToHiddenState();
        return;
      }

      if (searchState === 'neutral') {
        if (medium) {
          setToHiddenState();
        } else {
          setToNeutralState();
        }
        return;
      }

      if (searchState === 'hidden') {
        setToHiddenState();
      }
      return;
    }

    if (movingUp) {
      if (searchState === 'hidden') {
        setToNeutralState();
        return;
      }

      if (searchState === 'neutral') {
        if (medium) {
          setToExpandedState();
        } else {
          setToNeutralState();
        }
        return;
      }

      if (searchState === 'expanded') {
        setToExpandedState();
      }
    }
  };

  const handleInputChange = useCallback((text: string) => {
    setQuery(text);
    setPanelState('searching');

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(() => {
      if (panelMode === 'routes') {
        void controller.searchRoutes(text).then((results) => {
          setPanelState(results.length > 0 ? 'results' : 'no_results');
        }).catch((error) => {
          console.error('Error searching routes:', error);
          setPanelState('error');
        });
        return;
      }

      if (!text.trim() || text.length < 3) {
        setPredictions([]);
        setPanelState('idle');
        return;
      }

      void searchPlaces({
        query: text,
        countryCode,
        location,
        radius,
      })
        .then((results) => {
          setPredictions(results);
          setPanelState(results.length > 0 ? 'results' : 'no_results');
        })
        .catch((error) => {
          console.error('Error fetching places from backend:', error);
          setPredictions([]);
          setPanelState('error');
        });
    }, 300);
  }, [controller, countryCode, location, panelMode, radius]);

  const clearSearch = useCallback(() => {
    setQuery('');
    setPredictions([]);
    setPanelState('idle');
    controller.clearRouteResults();
    controller.clearDestinationResults();
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
  }, [controller]);

  const handleModeChange = useCallback((mode: SearchMode) => {
    setPanelMode(mode);
    setQuery('');
    setPredictions([]);
    setPanelState('idle');
    controller.setMode(mode);
    controller.clearRouteResults();
    controller.clearDestinationResults();
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
  }, [controller]);

  const handleTargetChange = useCallback((target: 'origin' | 'destination') => {
    onSelectionTargetChange?.(target);
  }, [onSelectionTargetChange]);

  const selectDestinationPlace = useCallback(async (place: Place) => {
    setIsLoading(true);
    try {
      const result = await getPlaceDetails(place.place_id);
      if (!result?.geometry?.location) {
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
      controller.setDestination({ latitude: selectedPlace.latitude, longitude: selectedPlace.longitude }, selectedPlace.structured_formatting.main_text);
      const suggestion = await controller.resolveDestinationByText(selectedPlace.structured_formatting.main_text, { latitude: selectedPlace.latitude, longitude: selectedPlace.longitude });
      if (suggestion) {
        onDestinationResolved?.({ place: selectedPlace, suggestion });
      }
      setQuery(place.structured_formatting.main_text);
      setPredictions([]);
      setPanelState(suggestion ? 'results' : 'no_results');
      setToHiddenState();
    } catch (error) {
      console.error('Error fetching place details from backend:', error);
      setPanelState('error');
    } finally {
      setIsLoading(false);
    }
  }, [controller, onDestinationResolved, onPlaceSelect, saveRecentPlace, setToHiddenState]);

  const handleRoutePress = useCallback((route: RouteSearchResult) => {
    onRouteSelect?.(route);
    setQuery(route.route.name);
    setPanelState('results');
    setToHiddenState();
  }, [onRouteSelect, setToHiddenState]);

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
          accessibilityLabel="Icono de ubicación"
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

  const renderRoute = ({ item }: { item: RouteSearchResult }) => (
    <TouchableOpacity
      style={[styles.predictionItem, { backgroundColor: colors.white, borderBottomColor: colors.gray200 }]}
      onPress={() => handleRoutePress(item)}
      activeOpacity={0.7}
    >
      <View style={styles.predictionContent}>
        <Ionicons
          name="bus-outline"
          size={20}
          color={colors.gray500}
          style={styles.locationIcon}
          accessibilityLabel="Icono de ruta"
        />
        <View style={styles.textContent}>
          <Text style={[styles.mainText, { color: colors.gray800 }]} numberOfLines={1}>
            {item.route.name}
          </Text>
          <Text style={[styles.secondaryText, { color: colors.gray600 }]} numberOfLines={1}>
            {item.route.originTerminalName} → {item.route.destinationTerminalName}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderRecentPlace = (item: RecentPlace) => (
    <TouchableOpacity
      key={item.place_id}
      style={[styles.predictionItem, { backgroundColor: colors.white, borderBottomColor: colors.gray200 }]}
      onPress={() => {
        void selectDestinationPlace(item);
      }}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Seleccionar ${item.structured_formatting.main_text}`}
      accessibilityHint="Lugar reciente"
    >
      <View style={styles.predictionContent}>
        <Ionicons
          name="time-outline"
          size={20}
          color={colors.gray500}
          style={styles.locationIcon}
          accessibilityLabel="Lugar reciente"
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

  const currentTitle = panelMode === 'destination' ? 'Destino' : 'Rutas';
  const routeSuggestion = controller.destinationSuggestion;
  const selectedOriginText = selectionTarget === 'origin' ? 'Toca el mapa para fijar tu origen' : 'Origen: GPS actual';
  const selectedDestinationText = selectionTarget === 'destination' ? 'Toca el mapa para fijar tu destino' : 'Destino: fijado';

  return (
    <PanGestureHandler onGestureEvent={onGestureEvent} onHandlerStateChange={onHandlerStateChange}>
      <Animated.View
        style={[
          styles.container,
          {
            height: searchHeight,
            transform: [{ translateY }],
            backgroundColor: colors.white,
            paddingBottom: insets.bottom > 0 ? Math.max(6, insets.bottom - 2) : 0,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.dragHandle}
          onPress={handleDragBarPress}
          activeOpacity={0.5}
          hitSlop={{ top: 10, bottom: 10, left: 20, right: 20 }}
        >
          <View style={[styles.dragIndicator, { backgroundColor: colors.gray300 }]} />
        </TouchableOpacity>

        <View style={styles.searchContainer}>
          <View style={styles.modeTabs}>
            <TouchableOpacity
              style={[
                styles.modeTab,
                {
                  backgroundColor: panelMode === 'destination' ? colors.primary : colors.gray100,
                  borderColor: panelMode === 'destination' ? colors.primary : colors.gray200,
                },
              ]}
              onPress={() => handleModeChange('destination')}
            >
              <Text style={[styles.modeTabText, { color: panelMode === 'destination' ? colors.white : colors.gray700 }]}>
                Destino
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.modeTab,
                {
                  backgroundColor: panelMode === 'routes' ? colors.primary : colors.gray100,
                  borderColor: panelMode === 'routes' ? colors.primary : colors.gray200,
                },
              ]}
              onPress={() => handleModeChange('routes')}
            >
              <Text style={[styles.modeTabText, { color: panelMode === 'routes' ? colors.white : colors.gray700 }]}>
                Rutas
              </Text>
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.inputWrapper,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)',
              },
            ]}
          >
            <Ionicons
              name="search"
              size={20}
              color={colors.gray500}
              style={styles.searchIcon}
              accessibilityLabel="Icono de búsqueda"
            />
            <TextInput
              ref={textInputRef}
              style={[styles.textInput, { color: colors.gray800 }]}
              value={query}
              onChangeText={handleInputChange}
              placeholder={panelMode === 'destination' ? placeholder : 'Buscar ruta o terminal'}
              placeholderTextColor={colors.gray400}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="search"
              onFocus={setToExpandedState}
              accessibilityLabel={panelMode === 'destination' ? 'Buscar destino' : 'Buscar rutas'}
              accessibilityHint="Escribe para buscar lugares o rutas"
              blurOnSubmit={false}
            />
            {(query.length > 0 || isLoading) && (
              <TouchableOpacity
                onPress={clearSearch}
                style={styles.clearButton}
                disabled={isLoading}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityHint="Borra el texto de búsqueda"
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color={colors.gray500} />
                ) : (
                  <Ionicons name="close-circle" size={20} color={colors.gray500} accessibilityLabel="Limpiar búsqueda" />
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={styles.summaryStrip}>
          <Text style={[styles.summaryText, { color: colors.gray700 }]} numberOfLines={2}>
            Modo {currentTitle}. {controller.destinationSuggestion ? controller.destinationSuggestion.explanation : 'Selecciona una opción para ver resultados y la ruta sugerida.'}
          </Text>
        </View>

        {panelMode === 'destination' && (
          <View style={[styles.routeSetupCard, { backgroundColor: colors.gray100, borderColor: colors.gray200 }]}>
            <View style={styles.routeSetupRow}>
              <TouchableOpacity
                style={[styles.pointChip, selectionTarget === 'origin' && { backgroundColor: colors.primary }]}
                onPress={() => handleTargetChange('origin')}
              >
                <Ionicons name="radio-button-on" size={12} color={selectionTarget === 'origin' ? colors.white : colors.gray600} />
                <Text style={[styles.pointChipText, { color: selectionTarget === 'origin' ? colors.white : colors.gray700 }]}>Origen</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.pointChip, selectionTarget === 'destination' && { backgroundColor: colors.primary }]}
                onPress={() => handleTargetChange('destination')}
              >
                <Ionicons name="location" size={12} color={selectionTarget === 'destination' ? colors.white : colors.gray600} />
                <Text style={[styles.pointChipText, { color: selectionTarget === 'destination' ? colors.white : colors.gray700 }]}>Destino</Text>
              </TouchableOpacity>
            </View>
            <Text style={[styles.routeSetupHint, { color: colors.gray600 }]} numberOfLines={2}>
              {selectedOriginText} · {selectedDestinationText}
            </Text>
          </View>
        )}

        <View style={styles.expandedContent}>
          {panelState === 'searching' && (
            <View style={styles.centerState}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={[styles.centerStateText, { color: colors.gray600 }]}>Buscando...</Text>
            </View>
          )}

          {panelState === 'error' && (
            <View style={styles.centerState}>
              <Ionicons name="alert-circle-outline" size={22} color={colors.gray500} />
              <Text style={[styles.centerStateText, { color: colors.gray600 }]}>No se pudo completar la búsqueda.</Text>
            </View>
          )}

          {panelState !== 'searching' && panelState !== 'error' && panelMode === 'destination' && (
            <>
              {controller.destinationSuggestion && (
                <View style={[styles.resultCard, { backgroundColor: colors.gray100, borderColor: colors.gray200 }]}>
                  <View style={styles.resultCardHeader}>
                    <View style={styles.resultCardIconWrap}>
                      <Ionicons name="bus-outline" size={18} color={colors.white} />
                    </View>
                    <View style={styles.resultCardHeaderText}>
                      <Text style={[styles.resultCardTitle, { color: colors.gray900 }]}>Ruta sugerida</Text>
                      <Text style={[styles.resultCardSubtitle, { color: colors.gray600 }]} numberOfLines={1}>
                        {controller.destinationSuggestion.route.name}
                      </Text>
                    </View>
                    <View style={[styles.resultCardBadge, { backgroundColor: colors.primary + '18' }]}>
                      <Text style={[styles.resultCardBadgeText, { color: colors.primary }]}>
                        {Math.max(1, Math.round(controller.destinationSuggestion.approxDurationSeconds / 60))} min
                      </Text>
                    </View>
                  </View>

                  <View style={styles.resultCardPoints}>
                    <View style={styles.resultPointRow}>
                      <View style={[styles.resultPointDot, { backgroundColor: colors.primary }]} />
                      <View style={styles.resultPointTextBlock}>
                        <Text style={[styles.resultPointLabel, { color: colors.gray600 }]}>Origen</Text>
                        <Text style={[styles.resultPointValue, { color: colors.gray800 }]} numberOfLines={2}>
                          {controller.selection.originLabel ?? 'Ubicación actual'}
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
                        <Text style={[styles.resultPointLabel, { color: colors.gray600 }]}>Destino</Text>
                        <Text style={[styles.resultPointValue, { color: colors.gray800 }]} numberOfLines={2}>
                          {controller.selection.destinationLabel ?? 'Destino seleccionado'}
                        </Text>
                        <Text style={[styles.resultPointMeta, { color: colors.gray600 }]} numberOfLines={1}>
                          {controller.destinationSuggestion.destinationStop.name}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.resultCardFooter}>
                    <View style={styles.resultStatPill}>
                      <Ionicons name="walk-outline" size={14} color={colors.gray700} />
                      <Text style={[styles.resultStatText, { color: colors.gray700 }]}>Camina a la parada</Text>
                    </View>
                    <View style={styles.resultStatPill}>
                      <Ionicons name="map-outline" size={14} color={colors.gray700} />
                      <Text style={[styles.resultStatText, { color: colors.gray700 }]}>
                        {Math.max(1, Math.round(controller.destinationSuggestion.approxDistanceMeters / 1000 * 10) / 10)} km aprox.
                      </Text>
                    </View>
                  </View>
                </View>
              )}

              {predictions.length > 0 ? (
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
                  <Text style={[styles.sectionTitle, { color: colors.gray700 }]}>Lugares buscados recientemente</Text>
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
                  <Text style={[styles.centerStateText, { color: colors.gray600 }]}>Escribe un destino para encontrar rutas válidas.</Text>
                </View>
              )}
            </>
          )}

          {panelState !== 'searching' && panelState !== 'error' && panelMode === 'routes' && (
            <>
              {routeResults.length > 0 ? (
                <View style={styles.resultsSection}>
                  <FlatList
                    data={routeResults}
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
                  <Text style={[styles.centerStateText, { color: colors.gray600 }]}>Busca una ruta específica, por ejemplo “David – Boquete”.</Text>
                </View>
              )}
            </>
          )}
        </View>
      </Animated.View>
    </PanGestureHandler>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 500,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: -2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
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
    gap: 8,
  },
  modeTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 18,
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
    borderRadius: 25,
    paddingHorizontal: 16,
    height: 50,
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
