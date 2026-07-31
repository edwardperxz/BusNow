import { useCallback, useMemo, useState } from 'react';

import { getPlaceDetails, searchPlaces } from '../../../services/mapProviders';
import { consumeMapUsage } from '../../../services/mapUsageService';
import {
  DestinationRouteSuggestion,
  listTransportRoutes,
  recordSearchLog,
  RouteSearchResult,
  searchRoutesByText,
  suggestRouteForDestination,
  TransportCoordinate,
} from '../../../services/supabaseTransport';

export type SearchMode = 'destination' | 'routes';
export type SearchViewState = 'idle' | 'searching' | 'results' | 'no_results' | 'error';

export interface SearchControllerSelection {
  origin: TransportCoordinate | null;
  destination: TransportCoordinate | null;
  originLabel: string | null;
  destinationLabel: string | null;
}

interface UseSearchControllerParams {
  passengerId?: string | null;
  deviceId?: string | null;
  fallbackOrigin?: TransportCoordinate | null;
}

export function useSearchController({ passengerId, deviceId, fallbackOrigin }: UseSearchControllerParams = {}) {
  const [mode, setMode] = useState<SearchMode>('destination');
  const [state, setState] = useState<SearchViewState>('idle');
  const [selection, setSelection] = useState<SearchControllerSelection>({
    origin: fallbackOrigin ?? null,
    destination: null,
    originLabel: null,
    destinationLabel: null,
  });
  const [destinationQuery, setDestinationQuery] = useState('');
  const [routeQuery, setRouteQuery] = useState('');
  const [destinationSuggestion, setDestinationSuggestion] = useState<DestinationRouteSuggestion | null>(null);
  const [routeResults, setRouteResults] = useState<RouteSearchResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  const hasSelection = useMemo(() => Boolean(selection.origin || selection.destination), [selection.destination, selection.origin]);

  const resolveDestinationByText = useCallback(async (query: string, originOverride?: TransportCoordinate | null) => {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      setDestinationSuggestion(null);
      setState('idle');
      return null;
    }

    setState('searching');
    setError(null);

    try {
      const referencePoint = originOverride ?? fallbackOrigin ?? { latitude: 8.9833, longitude: -79.5167 };
      const predictions = await searchPlaces({
        query: trimmedQuery,
        countryCode: 'PA',
        location: `${referencePoint.latitude},${referencePoint.longitude}`,
        radius: 50000,
      });

      const topPrediction = predictions[0];
      if (!topPrediction) {
        setState('no_results');
        setDestinationSuggestion(null);
        return null;
      }

      const placeDetails = await getPlaceDetails(topPrediction.place_id);
      const destination = placeDetails?.geometry?.location
        ? { latitude: placeDetails.geometry.location.lat, longitude: placeDetails.geometry.location.lng }
        : null;

      if (!destination) {
        setState('error');
        setError('No se pudo resolver el destino.');
        return null;
      }

      const origin = originOverride ?? selection.origin ?? fallbackOrigin ?? null;
      if (!origin) {
        setState('error');
        setError('No hay una ubicación de origen disponible.');
        return null;
      }

      const suggestion = await suggestRouteForDestination(origin, destination);
      if (!suggestion) {
        setState('no_results');
        setDestinationSuggestion(null);
        setSelection((current) => ({
          ...current,
          destination,
          destinationLabel: topPrediction.structured_formatting.main_text,
        }));
        return null;
      }

      setDestinationSuggestion(suggestion);
      setSelection({
        origin,
        destination,
        originLabel: selection.originLabel,
        destinationLabel: topPrediction.structured_formatting.main_text,
      });
      setState('results');

      await Promise.all([
        recordSearchLog({
          mode: 'destination_mode',
          passengerId: passengerId ?? null,
          deviceId: deviceId ?? null,
          origin,
          destination,
          selectedRouteId: suggestion.route.id,
          selectedOriginStopId: suggestion.originStop.id,
          selectedDestinationStopId: suggestion.destinationStop.id,
        }),
        consumeMapUsage({
          eventType: 'destination_mode',
          userKey: deviceId ?? passengerId ?? 'anonymous',
          passengerId,
          isGuest: !passengerId,
        }),
      ]);

      return suggestion;
    } catch (caughtError) {
      console.error('[useSearchController] destination search failed', caughtError);
      setState('error');
      setError(caughtError instanceof Error ? caughtError.message : 'No se pudo calcular la ruta.');
      return null;
    }
  }, [deviceId, fallbackOrigin, passengerId, selection.origin, selection.originLabel]);

  const searchRoutes = useCallback(async (query: string) => {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      setRouteResults([]);
      setState('idle');
      return [];
    }

    setState('searching');
    setError(null);

    try {
      const results = await searchRoutesByText(trimmedQuery);
      setRouteResults(results);
      setState(results.length > 0 ? 'results' : 'no_results');

      await Promise.all([
        recordSearchLog({
          mode: 'routes_mode',
          passengerId: passengerId ?? null,
          deviceId: deviceId ?? null,
          selectedRouteId: results[0]?.route.id ?? null,
        }),
        consumeMapUsage({
          eventType: 'routes_mode',
          userKey: deviceId ?? passengerId ?? 'anonymous',
          passengerId,
          isGuest: !passengerId,
        }),
      ]);

      return results;
    } catch (caughtError) {
      console.error('[useSearchController] route search failed', caughtError);
      setState('error');
      setError(caughtError instanceof Error ? caughtError.message : 'No se pudieron buscar rutas.');
      return [];
    }
  }, [deviceId, passengerId]);

  const setOrigin = useCallback((origin: TransportCoordinate | null, label?: string | null) => {
    setSelection((current) => ({
      ...current,
      origin,
      originLabel: label ?? current.originLabel,
    }));
  }, []);

  const setDestination = useCallback((destination: TransportCoordinate | null, label?: string | null) => {
    setSelection((current) => ({
      ...current,
      destination,
      destinationLabel: label ?? current.destinationLabel,
    }));
  }, []);

  const clearDestinationResults = useCallback(() => {
    setDestinationSuggestion(null);
    setSelection((current) => ({
      ...current,
      destination: null,
      destinationLabel: null,
    }));
    setState('idle');
    setError(null);
  }, []);

  const clearRouteResults = useCallback(() => {
    setRouteResults([]);
    setState('idle');
    setError(null);
  }, []);

  return {
    mode,
    setMode,
    state,
    setState,
    selection,
    setOrigin,
    setDestination,
    destinationQuery,
    setDestinationQuery,
    routeQuery,
    setRouteQuery,
    destinationSuggestion,
    routeResults,
    error,
    hasSelection,
    resolveDestinationByText,
    searchRoutes,
    clearDestinationResults,
    clearRouteResults,
    listTransportRoutes,
  };
}