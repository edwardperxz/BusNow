import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, Region } from 'react-native-maps';

import { OpenFreeMapHandle, OpenFreeMapViewProps } from './OpenFreeMapView.types';

const MAP_DELTA = {
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
};

const MAP_EDGE_PADDING = {
  top: 80,
  right: 60,
  bottom: 220,
  left: 60,
};

const OpenFreeMapView = forwardRef<OpenFreeMapHandle, OpenFreeMapViewProps>(
  (
    {
      initialCenter,
      location,
      routeCoordinates,
      etaCoordinates,
      buses,
      selectedBusId,
      selectedPlace,
      routeOrigin,
      routeDestination,
      manualOrigin,
      manualDestination,
      passengerPoint,
      onSelectBus,
      onRegionChange,
      onMapClick,
    },
    ref
  ) => {
    const mapRef = useRef<MapView>(null);

    const initialRegion: Region = {
      latitude: initialCenter.latitude,
      longitude: initialCenter.longitude,
      ...MAP_DELTA,
    };

    useImperativeHandle(ref, () => ({
      centerOnUser: () => {
        if (!location || !mapRef.current) {
          return;
        }

        mapRef.current.animateToRegion(
          {
            latitude: location.latitude,
            longitude: location.longitude,
            ...MAP_DELTA,
          },
          600
        );
      },
    }));

    useEffect(() => {
      if (!selectedPlace || !mapRef.current) {
        return;
      }

      mapRef.current.animateToRegion(
        {
          latitude: selectedPlace.latitude,
          longitude: selectedPlace.longitude,
          ...MAP_DELTA,
        },
        700
      );
    }, [selectedPlace]);

    useEffect(() => {
      if (!mapRef.current) {
        return;
      }

      const coordinates = [manualOrigin, manualDestination].filter(
        (coordinate): coordinate is { latitude: number; longitude: number } => Boolean(coordinate)
      );

      if (coordinates.length === 0) {
        return;
      }

      if (coordinates.length === 1) {
        mapRef.current.animateToRegion(
          {
            latitude: coordinates[0].latitude,
            longitude: coordinates[0].longitude,
            ...MAP_DELTA,
          },
          650
        );
        return;
      }

      mapRef.current.fitToCoordinates(coordinates, {
        edgePadding: MAP_EDGE_PADDING,
        animated: true,
      });
    }, [manualOrigin, manualDestination]);

    return (
      <View style={styles.container}>
        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={initialRegion}
          showsUserLocation={Boolean(location)}
          showsMyLocationButton={false}
          onRegionChangeComplete={(region) => {
            onRegionChange?.({
              latitude: region.latitude,
              longitude: region.longitude,
              latitudeDelta: region.latitudeDelta,
              longitudeDelta: region.longitudeDelta,
            });
          }}
          onPress={(event) => {
            const coordinate = event.nativeEvent.coordinate;
            onMapClick?.({ latitude: coordinate.latitude, longitude: coordinate.longitude });
          }}
        >
          {routeCoordinates.length > 0 && (
            <Polyline
              coordinates={routeCoordinates}
              strokeColor="#5BC0EB"
              strokeWidth={4}
              lineDashPattern={[]}
            />
          )}

          {routeOrigin && (
            <Marker coordinate={routeOrigin} pinColor="#2E7D32" title={routeOrigin.address || 'Origen'} />
          )}

          {routeDestination && (
            <Marker coordinate={routeDestination} pinColor="#C62828" title={routeDestination.address || 'Destino'} />
          )}

          {etaCoordinates.length > 0 && (
            <Polyline
              coordinates={etaCoordinates}
              strokeColor="#5BC0EB"
              strokeWidth={3}
              lineDashPattern={[2, 4]}
            />
          )}

          {location && (
            <Marker coordinate={location} pinColor="#00695C" title="Tu ubicación" />
          )}

          {passengerPoint && (
            <Marker coordinate={passengerPoint} pinColor="#FF8A00" title="Destino marcado" />
          )}

          {manualOrigin && (
            <Marker coordinate={manualOrigin} pinColor="#1565C0" title="Origen fijado" />
          )}

          {manualDestination && (
            <Marker coordinate={manualDestination} pinColor="#E65100" title="Destino fijado" />
          )}

          {buses.map((bus) => {
            const isSelected = bus.busId === selectedBusId;
            return (
              <Marker
                key={bus.busId}
                coordinate={{ latitude: bus.latitude, longitude: bus.longitude }}
                onPress={() => onSelectBus(bus.busId)}
                tracksViewChanges={false}
              >
                <View style={[styles.busMarker, isSelected && styles.busMarkerSelected]}>
                  <Text style={styles.busMarkerText}>{bus.busId.slice(0, 3).toUpperCase()}</Text>
                </View>
              </Marker>
            );
          })}
        </MapView>
      </View>
    );
  }
);

OpenFreeMapView.displayName = 'OpenFreeMapView';

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  busMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#2F80ED',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  busMarkerSelected: {
    backgroundColor: '#0066FF',
    transform: [{ scale: 1.12 }],
  },
  busMarkerText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
});

export default OpenFreeMapView;
