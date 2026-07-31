import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';

import { useSearch } from '../context/SearchContext';
import { useSettings } from '../context/SettingsContext';
import { DEMO_MODE } from '../demo/demoConfig';
import { useDynamicETA } from '../hooks/useDynamicETA';
import { useAppTheme } from '../hooks/useAppTheme';
import MapEtaCard from '../features/map/components/MapEtaCard';
import MapControlsPanel from '../features/map/components/MapControlsPanel';
import { useMapScreenState } from '../features/map/hooks/useMapScreenState';
import { SelectedPlace } from '../features/map/types';
import { decodePolyline } from '../utils/polyline';
import OpenFreeMapView from '../features/map/components/OpenFreeMapView';
import { OpenFreeMapHandle } from '../features/map/components/OpenFreeMapView.types';
import ScreenShell from '../components/layout/ScreenShell';
import MapLoadingState from '../features/map/components/MapLoadingState';
import OpenSourcePlacesSearch from '../features/map/components/OpenSourcePlacesSearch';
import { MapCoordinate, RoutePoint } from '../features/map/types';
import { RouteSearchResult, DestinationRouteSuggestion } from '../services/supabaseTransport';
import { getRoadDirections, reversePlaceLookup } from '../services/mapProviders';
import { nearestPointOnPolyline } from '../utils/geo';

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

export default function MapScreenShared() {
  const { colors } = useAppTheme();
  const { t } = useSettings();
  const { setSearchState } = useSearch();
  const mapRef = useRef<OpenFreeMapHandle>(null);
  const {
    region,
    setRegion,
    location,
    isLoading,
    loadingRoute,
    selectedPlace,
    setSelectedPlace,
    routeCoordinates,
    routeOrigin,
    routeDestination,
    availableRoutes,
    activeRouteName,
    cycleRoute,
    buses,
    selectedBusId,
    setSelectedBusId,
    passengerPoint,
    setPassengerPoint,
    defaultCoordinates,
  } = useMapScreenState();
  const [searchRouteCoordinates, setSearchRouteCoordinates] = useState<MapCoordinate[]>([]);
  const [searchRouteOrigin, setSearchRouteOrigin] = useState<RoutePoint | null>(null);
  const [searchRouteDestination, setSearchRouteDestination] = useState<RoutePoint | null>(null);
  const [walkingRouteCoordinates, setWalkingRouteCoordinates] = useState<MapCoordinate[]>([]);
  const [selectionTarget, setSelectionTarget] = useState<'origin' | 'destination'>('destination');
  const [manualOrigin, setManualOrigin] = useState<{ latitude: number; longitude: number } | null>(null);
  const [manualDestination, setManualDestination] = useState<{ latitude: number; longitude: number } | null>(null);

  const { eta, loading: etaLoading, error: etaError, lastUpdatedAt, isStale } = useDynamicETA({
    busId: selectedBusId || '',
    stopLocation: passengerPoint,
    enabled: Boolean(selectedBusId && passengerPoint),
  });

  const etaCoordinates = useMemo(
    () => (eta?.polyline ? decodePolyline(eta.polyline) : []),
    [eta?.polyline]
  );

  const handlePlaceSelect = (place: SelectedPlace) => {
    setSelectedPlace(place);
  };

  const handleDestinationResolved = useCallback((payload: {
    place: SelectedPlace;
    suggestion: DestinationRouteSuggestion;
  }) => {
    setSelectedPlace(payload.place);
    const built = buildRoutePointsFromStops([
      payload.suggestion.originStop,
      ...payload.suggestion.stopsOnPath.slice(1, -1),
      payload.suggestion.destinationStop,
    ].map((stop) => ({
      id: stop.id,
      name: stop.name,
      lat: stop.lat,
      lng: stop.lng,
    })));
    setSearchRouteCoordinates(built.coordinates);
    setSearchRouteOrigin(built.origin);
    setSearchRouteDestination(built.destination);
  }, []);

  const handleRouteSelect = useCallback((route: RouteSearchResult) => {
    const built = buildRoutePointsFromStops(route.routeStops.map((routeStop) => ({
      id: routeStop.stop.id,
      name: routeStop.stop.name,
      lat: routeStop.stop.lat,
      lng: routeStop.stop.lng,
    })));
    setSearchRouteCoordinates(built.coordinates);
    setSearchRouteOrigin(built.origin);
    setSearchRouteDestination(built.destination);
  }, []);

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
  const effectiveRouteDestination = searchRouteDestination ?? routeDestination;

  useEffect(() => {
    if (!passengerPoint || effectiveRouteCoordinates.length < 2) {
      setWalkingRouteCoordinates([]);
      return;
    }

    let cancelled = false;

    const buildWalkingRoute = async () => {
      const nearestPoint = nearestPointOnPolyline(passengerPoint, effectiveRouteCoordinates);
      if (!nearestPoint) {
        setWalkingRouteCoordinates([]);
        return;
      }

      const walkingThresholdMeters = 160;
      if (nearestPoint.distanceMeters <= walkingThresholdMeters) {
        setWalkingRouteCoordinates([]);
        return;
      }

      try {
        const walkingDirections = await getRoadDirections({
          origin: passengerPoint,
          destination: { latitude: nearestPoint.latitude, longitude: nearestPoint.longitude },
          profile: 'foot',
        });

        if (cancelled) {
          return;
        }

        setWalkingRouteCoordinates(decodePolyline(walkingDirections.polyline));
      } catch (error) {
        console.warn('[Map] No se pudo construir la ruta a pie.', error);
        if (!cancelled) {
          setWalkingRouteCoordinates([]);
        }
      }
    };

    void buildWalkingRoute();

    return () => {
      cancelled = true;
    };
  }, [effectiveRouteCoordinates, passengerPoint]);

  const handleMapClick = useCallback((coordinate: { latitude: number; longitude: number }) => {
    void (async () => {
      try {
        const resolvedPlace = await reversePlaceLookup(coordinate);

        const selectedResolvedPlace = resolvedPlace
          ? {
              place_id: resolvedPlace.place_id,
              description: resolvedPlace.description,
              structured_formatting: resolvedPlace.structured_formatting,
              latitude: resolvedPlace.latitude,
              longitude: resolvedPlace.longitude,
            }
          : {
              place_id: `coord:${coordinate.latitude},${coordinate.longitude}`,
              description: 'Ubicación aproximada',
              structured_formatting: {
                main_text: 'Ubicación aproximada',
                secondary_text: `${coordinate.latitude.toFixed(6)}, ${coordinate.longitude.toFixed(6)}`,
              },
              latitude: coordinate.latitude,
              longitude: coordinate.longitude,
            };

        setSelectedPlace(selectedResolvedPlace);

        if (selectionTarget === 'origin') {
          setManualOrigin({ latitude: selectedResolvedPlace.latitude, longitude: selectedResolvedPlace.longitude });
          setPassengerPoint({ latitude: selectedResolvedPlace.latitude, longitude: selectedResolvedPlace.longitude });
          return;
        }

        setManualDestination({ latitude: selectedResolvedPlace.latitude, longitude: selectedResolvedPlace.longitude });
        setPassengerPoint({ latitude: selectedResolvedPlace.latitude, longitude: selectedResolvedPlace.longitude });
      } catch (error) {
        const fallbackPlace = {
          place_id: `coord:${coordinate.latitude},${coordinate.longitude}`,
          description: 'Ubicación aproximada',
          structured_formatting: {
            main_text: 'Ubicación aproximada',
            secondary_text: `${coordinate.latitude.toFixed(6)}, ${coordinate.longitude.toFixed(6)}`,
          },
          latitude: coordinate.latitude,
          longitude: coordinate.longitude,
        };

        setSelectedPlace(fallbackPlace);

        if (selectionTarget === 'origin') {
          setManualOrigin({ latitude: coordinate.latitude, longitude: coordinate.longitude });
          return;
        }

        setManualDestination({ latitude: coordinate.latitude, longitude: coordinate.longitude });
        setPassengerPoint({ latitude: coordinate.latitude, longitude: coordinate.longitude });
      }
    })();
  }, [selectionTarget, setPassengerPoint, setSelectedPlace]);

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
              routeCoordinates={effectiveRouteCoordinates}
              etaCoordinates={walkingRouteCoordinates}
          buses={buses}
          selectedBusId={selectedBusId}
          selectedPlace={selectedPlace}
              routeOrigin={effectiveRouteOrigin}
              routeDestination={effectiveRouteDestination}
              manualOrigin={manualOrigin}
              manualDestination={manualDestination}
          passengerPoint={passengerPoint}
          onSelectBus={setSelectedBusId}
          onRegionChange={setRegion}
              onMapClick={handleMapClick}
        />

        {(isLoading || loadingRoute) && <MapLoadingState colors={colors} />}

        <MapControlsPanel
          colors={colors}
          busesCount={buses.length}
          activeRouteName={activeRouteName}
          hasMultipleRoutes={availableRoutes.length > 1}
          onPreviousRoute={() => cycleRoute('previous')}
          onNextRoute={() => cycleRoute('next')}
          location={location}
          onCenterUser={centerOnUser}
          demoMode={DEMO_MODE}
        />

        <MapEtaCard
          colors={colors}
          selectedBusId={selectedBusId}
          hasStopLocation={Boolean(passengerPoint)}
          etaLoading={etaLoading}
          etaError={etaError}
          eta={eta ? { durationText: eta.durationText, distanceText: eta.distanceText } : null}
          lastUpdatedAt={lastUpdatedAt}
          isStale={isStale}
          usageMessage={etaError && etaError.includes('5 usos') ? etaError : null}
        />
      </View>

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
});
