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
    // Se deja en null a propósito: mientras el usuario no fije un origen manual, la resolución
    // usa el fallbackOrigin más reciente (la ubicación actual del pasajero) como punto de partida.
    origin: null,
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
      const referencePoint = originOverride ?? fallbackOrigin ?? { latitude: 8.4333, longitude: -82.4333 };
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
        setError('No pudimos encontrar la dirección seleccionada. Intenta con otro término.');
        return null;
      }

      const origin = originOverride ?? selection.origin ?? fallbackOrigin ?? null;
      if (!origin) {
        setState('error');
        setError('Necesitamos saber tu ubicación de partida. Activa la ubicación o selecciona un punto de inicio.');
        return null;
      }

      const suggestion = await suggestRouteForDestination(origin, destination);

      // Consumo de uso: se descuenta tras resolver el lugar (geocoding),
      // independientemente de si se encontró ruta. Las llamadas a searchPlaces
      // y getPlaceDetails ya gastaron recursos del backend.
      void Promise.all([
        recordSearchLog({
          mode: 'destination_mode',
          passengerId: passengerId ?? null,
          deviceId: deviceId ?? null,
          origin,
          destination,
          destinationLabel: topPrediction.structured_formatting.main_text,
          selectedRouteId: suggestion?.route.id ?? null,
          selectedOriginStopId: suggestion?.originStop.id ?? null,
          selectedDestinationStopId: suggestion?.destinationStop.id ?? null,
        }),
        consumeMapUsage({
          eventType: 'eta',
          userKey: deviceId ?? passengerId ?? 'anonymous',
          passengerId,
          isGuest: !passengerId,
        }),
      ]).catch(() => {
        // best-effort
      });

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

      return suggestion;
    } catch (caughtError) {
      console.error('[useSearchController] destination search failed', caughtError);
      setState('error');
      setError('No pudimos buscar direcciones. Verifica tu conexión e intenta de nuevo.');
      return null;
    }
  }, [deviceId, fallbackOrigin, passengerId, selection.origin, selection.originLabel]);

  const resolveDestinationForPlace = useCallback(async (destination: TransportCoordinate, label: string) => {
    setState('searching');
    setError(null);

    const origin = selection.origin ?? fallbackOrigin ?? null;
    if (!origin) {
      setState('error');
      setError('Necesitamos saber tu ubicación de partida. Activa la ubicación o selecciona un punto de inicio.');
      setDestinationSuggestion(null);
      return null;
    }

    try {
      const suggestion = await suggestRouteForDestination(origin, destination);

      // Fija el destino aunque no exista una ruta que lo conecte.
      setSelection((current) => ({
        ...current,
        origin,
        destination,
        destinationLabel: label,
      }));

      if (!suggestion) {
        setDestinationSuggestion(null);
        setState('no_results');
        return null;
      }

      setDestinationSuggestion(suggestion);
      setState('results');

      void Promise.all([
        recordSearchLog({
          mode: 'destination_mode',
          passengerId: passengerId ?? null,
          deviceId: deviceId ?? null,
          origin,
          destination,
          destinationLabel: label,
          selectedRouteId: suggestion.route.id,
          selectedOriginStopId: suggestion.originStop.id,
          selectedDestinationStopId: suggestion.destinationStop.id,
        }),
        consumeMapUsage({
          eventType: 'eta',
          userKey: deviceId ?? passengerId ?? 'anonymous',
          passengerId,
          isGuest: !passengerId,
        }),
      ]).catch(() => {
        // Logging best-effort: no debe afectar la experiencia.
      });

      return suggestion;
    } catch (caughtError) {
      console.error('[useSearchController] destination resolution failed', caughtError);
      setState('error');
      setError('No pudimos calcular la ruta. Verifica tu conexión e intenta de nuevo.');
      setDestinationSuggestion(null);
      throw caughtError;
    }
  }, [deviceId, fallbackOrigin, passengerId, selection.origin]);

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

      // La búsqueda de rutas es un filtro LOCAL sobre el grafo ya cacheado: no tiene costo de API,
      // así que NO consume el cupo de prueba del invitado ni escribe un search_log por cada tecla
      // (registrar `results[0]` como "selección" en cada pulsación era ruido y gasto innecesario).
      // El registro de una selección real de ruta corresponde al momento en que el usuario la elige.
      return results;
    } catch (caughtError) {
      console.error('[useSearchController] route search failed', caughtError);
      setState('error');
      setError('No pudimos buscar rutas. Inténtalo de nuevo más tarde.');
      throw caughtError;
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
    resolveDestinationForPlace,
    searchRoutes,
    clearDestinationResults,
    clearRouteResults,
    listTransportRoutes,
  };
}