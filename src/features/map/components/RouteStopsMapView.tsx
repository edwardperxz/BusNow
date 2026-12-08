import React, { useMemo } from 'react';
import OpenFreeMapView from './OpenFreeMapView';
import { MapStopMarker } from './OpenFreeMapView.types';
import { RouteStop } from '../../routes/types';
import { DEFAULT_MAP_COORDINATES } from '../constants';
import { MapCoordinate, RoutePoint } from '../types';
import { useRoadRouteCoordinates } from '../hooks/useRoadRouteCoordinates';
import { translate } from '../../../services/i18n';

interface RouteStopsMapViewProps {
  stops: RouteStop[];
  routeCoordinates?: MapCoordinate[];
  /** Polyline codificada almacenada de la ruta (para trazar por carretera igual que el mapa principal). */
  encodedPolyline?: string | null;
  originLabel?: string;
  destinationLabel?: string;
  /** Parada seleccionada (p. ej. tocada en la lista): el mapa se centra en ella. */
  selectedStopId?: string | null;
  /** Llamado al tocar una parada directamente en el mapa, para sincronizar con la lista. */
  onStopPress?: (stopId: string) => void;
}

export default function RouteStopsMapView({
  stops,
  routeCoordinates: routeCoordinatesProp,
  encodedPolyline,
  originLabel,
  destinationLabel,
  selectedStopId = null,
  onStopPress,
}: RouteStopsMapViewProps) {
  const orderedStops = useMemo(
    () => [...stops].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [stops]
  );

  const validStops = useMemo(
    () =>
      orderedStops.filter(
        (s) =>
          Number.isFinite(s.coordinates?.latitude) &&
          Number.isFinite(s.coordinates?.longitude)
      ),
    [orderedStops]
  );

  // Paradas como coordenadas: waypoints para trazar el recorrido por carretera.
  const stopCoordinates = useMemo<MapCoordinate[]>(
    () => validStops.map((s) => ({ latitude: s.coordinates.latitude, longitude: s.coordinates.longitude })),
    [validStops]
  );

  // Paradas públicas para dibujar como puntos con su nombre (info para pasajeros/turistas).
  const stopMarkers = useMemo<MapStopMarker[]>(
    () =>
      validStops.map((s) => ({
        id: s.id,
        name: s.name,
        latitude: s.coordinates.latitude,
        longitude: s.coordinates.longitude,
        order: s.order,
      })),
    [validStops]
  );

  // Centro por defecto: la primera parada de la ruta (fallback al terminal si no hay paradas).
  const initialCenter = useMemo<MapCoordinate>(() => {
    if (validStops.length === 0) {
      return { latitude: DEFAULT_MAP_COORDINATES.latitude, longitude: DEFAULT_MAP_COORDINATES.longitude };
    }
    const first = validStops[0];
    return { latitude: first.coordinates.latitude, longitude: first.coordinates.longitude };
  }, [validStops]);

  // Enfoca el mapa en la primera parada con zoom a nivel calle, en lugar de encuadrar la ruta
  // completa: así se ve bien la calle donde inicia el recorrido.
  const initialFocus = useMemo(
    () => (validStops.length > 0
      ? { latitude: validStops[0].coordinates.latitude, longitude: validStops[0].coordinates.longitude, zoom: 16 }
      : null),
    [validStops]
  );

  const focusedStop = useMemo<{ id: string; latitude: number; longitude: number } | null>(() => {
    if (!selectedStopId) return null;
    const stop = validStops.find((s) => s.id === selectedStopId);
    return stop ? { id: stop.id, latitude: stop.coordinates.latitude, longitude: stop.coordinates.longitude } : null;
  }, [selectedStopId, validStops]);

  // Trazado por carretera (polyline almacenada válida u OSRM), idéntico al del mapa principal.
  const roadCoordinates = useRoadRouteCoordinates({ stops: stopCoordinates, encodedPolyline });

  // Mientras OSRM resuelve, se muestra el trazado inicial disponible (polyline decodificada del
  // padre o línea recta entre paradas) para no dejar el mapa sin ruta.
  const routeCoordinates = useMemo<MapCoordinate[]>(
    () => (roadCoordinates.length > 0
      ? roadCoordinates
      : routeCoordinatesProp && routeCoordinatesProp.length > 0
        ? routeCoordinatesProp
        : stopCoordinates),
    [roadCoordinates, routeCoordinatesProp, stopCoordinates]
  );

  const routeOrigin = useMemo<RoutePoint | null>(() => {
    if (routeCoordinatesProp && routeCoordinatesProp.length > 0) {
      return {
        latitude: routeCoordinatesProp[0].latitude,
        longitude: routeCoordinatesProp[0].longitude,
        address: originLabel || validStops[0]?.name || translate('system.origin'),
      };
    }

    if (validStops.length === 0) return null;
    const first = validStops[0];
    return { latitude: first.coordinates.latitude, longitude: first.coordinates.longitude, address: originLabel || first.name };
  }, [originLabel, routeCoordinatesProp, validStops]);

  const routeDestination = useMemo<RoutePoint | null>(() => {
    if (routeCoordinatesProp && routeCoordinatesProp.length > 1) {
      const lastCoordinate = routeCoordinatesProp[routeCoordinatesProp.length - 1];
      return {
        latitude: lastCoordinate.latitude,
        longitude: lastCoordinate.longitude,
        address: destinationLabel || validStops[validStops.length - 1]?.name || translate('system.destination'),
      };
    }

    if (validStops.length < 2) return null;
    const last = validStops[validStops.length - 1];
    return { latitude: last.coordinates.latitude, longitude: last.coordinates.longitude, address: destinationLabel || last.name };
  }, [destinationLabel, routeCoordinatesProp, validStops]);

  return (
    <OpenFreeMapView
      initialCenter={initialCenter}
      initialFocus={initialFocus}
      location={null}
      routeCoordinates={routeCoordinates}
      stops={stopMarkers}
      focusedStop={focusedStop}
      onStopPress={onStopPress}
      selectedPlace={null}
      routeOrigin={routeOrigin}
      routeDestination={routeDestination}
      passengerPoint={null}
    />
  );
}
