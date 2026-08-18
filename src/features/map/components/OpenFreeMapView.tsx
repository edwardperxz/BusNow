import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Callout, Marker, Polyline, Region } from 'react-native-maps';

import { useSettings } from '../../../context/SettingsContext';
import { OpenFreeMapHandle, OpenFreeMapViewProps } from './OpenFreeMapView.types';
import {
  ROUTE_POLYLINE_VISIBLE_WIDTH,
  ROUTE_POLYLINE_HIT_AREA_WIDTH,
  MAP_MIN_ZOOM,
  MAP_MAX_ZOOM,
  DARK_MAP_STYLE,
  TRIP_SEGMENT_COLORS,
} from '../constants';

const MAP_DELTA = {
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
};

// Delta de nivel calle: usado al centrar una parada seleccionada, con más zoom que el encuadre normal.
const STOP_FOCUS_DELTA = {
  latitudeDelta: 0.004,
  longitudeDelta: 0.004,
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
      initialFocus,
      location,
      routeCoordinates,
      etaCoordinates,
      transferRouteCoordinates,
      secondTransferRouteCoordinates,
      originWalkCoordinates,
      transferWalkCoordinates,
      legLabels,
      tripSegmentMarkers,
      boundsCoordinates,
      stops,
      focusedStop,
      alightStopId,
      onStopPress,
      selectedPlace,
      routeOrigin,
      routeDestination,
      routeDestinationLabel,
      manualOrigin,
      manualDestination,
      passengerPoint,
      onRegionChange,
      onMapClick,
      onInteractionStart,
      onInteractionEnd,
      enablePolylineHitArea,
      onPolylineTap,
    },
    ref
  ) => {
    const { t, mapType, theme } = useSettings();
    const isDark = theme === 'dark';
    // El estilo oscuro (customMapStyle) solo aplica al mapa Estándar (Google Maps): en híbrido
    // (satélite) no tiene efecto. En Apple Maps (iOS) el aspecto lo controla userInterfaceStyle.
    const customMapStyle = isDark && mapType === 'standard' ? DARK_MAP_STYLE : undefined;
    const mapRef = useRef<MapView>(null);
    // El mapa se centra en la ubicación del usuario UNA sola vez, cuando el GPS resuelve al arrancar.
    const hasCenteredOnUserRef = useRef(false);
    // Solo la parada recién (de)seleccionada necesita `tracksViewChanges` para repintar su color;
    // el resto se mantiene en `false` para no penalizar el rendimiento con muchas paradas.
    const previousFocusedStopIdRef = useRef<string | null>(null);

    // react-native-maps usa deltas de región, no niveles de zoom: convertimos el zoom
    // (escala tipo web) a un delta aproximado (360 / 2^zoom) para el encuadre de la parada.
    const focusDelta = initialFocus ? 360 / Math.pow(2, initialFocus.zoom) : null;
    const initialRegion: Region = initialFocus && focusDelta
      ? {
          latitude: initialFocus.latitude,
          longitude: initialFocus.longitude,
          latitudeDelta: focusDelta,
          longitudeDelta: focusDelta,
        }
      : {
          latitude: initialCenter.latitude,
          longitude: initialCenter.longitude,
          ...MAP_DELTA,
        };

    // Centra el mapa en la ubicación del usuario una sola vez, al resolver el GPS al arrancar.
    // No interfiere si ya hay un lugar/ruta activos (esos tienen su propio encuadre).
    useEffect(() => {
      if (!location || !mapRef.current || hasCenteredOnUserRef.current) {
        return;
      }
      if (selectedPlace || routeCoordinates.length >= 2) {
        hasCenteredOnUserRef.current = true;
        return;
      }
      hasCenteredOnUserRef.current = true;
      mapRef.current.animateToRegion(
        { latitude: location.latitude, longitude: location.longitude, ...MAP_DELTA },
        600
      );
    }, [location, selectedPlace, routeCoordinates]);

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

      // Si hay una ruta trazada, el encuadre de la ruta tiene prioridad sobre centrar el lugar.
      if (routeCoordinates.length >= 2) {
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
    }, [selectedPlace, routeCoordinates]);

    // Encuadra el viaje completo: ruta de bus + destino seleccionado. Usa `boundsCoordinates`
    // (trazado COMPLETO, sin recortar por la animación de dibujado progresivo) cuando se provee,
    // para que el zoom no vibre mientras el trazo se dibuja tramo por tramo; si no se provee, cae
    // en el comportamiento anterior (usar directamente las coordenadas de render).
    // Con enfoque fijo (detalle de ruta) se omite: el mapa se queda en la primera parada.
    const routeBoundsPoints = useMemo(
      () =>
        boundsCoordinates ?? [
          ...(originWalkCoordinates ?? []),
          ...routeCoordinates,
          ...(transferRouteCoordinates ?? []),
          ...(secondTransferRouteCoordinates ?? []),
          ...(transferWalkCoordinates ?? []).flat(),
        ],
      [
        boundsCoordinates,
        originWalkCoordinates,
        routeCoordinates,
        transferRouteCoordinates,
        secondTransferRouteCoordinates,
        transferWalkCoordinates,
      ]
    );
    useEffect(() => {
      if (!mapRef.current || routeBoundsPoints.length < 2 || initialFocus) {
        return;
      }

      const focusPoints = [
        ...routeBoundsPoints,
        // El indicador "bájate aquí" (parada real, no el fin del trazo dibujado) SIEMPRE debe
        // quedar dentro del encuadre: sin esto, cuando la parada real cae unos metros fuera del
        // trazo (por la proyección sobre la carretera), el mapa se ajusta tan de cerca que el
        // marcador queda fuera de vista y hay que alejar el zoom a mano para verlo.
        ...(routeDestination ? [routeDestination] : []),
        ...(passengerPoint ? [passengerPoint] : []),
      ];
      mapRef.current.fitToCoordinates(focusPoints, {
        edgePadding: MAP_EDGE_PADDING,
        animated: true,
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [routeBoundsPoints, routeDestination, passengerPoint, initialFocus]);

    // Centra el mapa en la parada seleccionada (p. ej. al tocarla en la lista de paradas).
    useEffect(() => {
      if (focusedStop && mapRef.current) {
        mapRef.current.animateToRegion(
          { latitude: focusedStop.latitude, longitude: focusedStop.longitude, ...STOP_FOCUS_DELTA },
          500
        );
      }
      // Se actualiza tras el render para que ese mismo ciclo aún trate a la parada anterior como
      // "recién deseleccionada" (tracksViewChanges) y repinte su color de vuelta al normal.
      previousFocusedStopIdRef.current = focusedStop?.id ?? null;
    }, [focusedStop]);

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
          mapType={mapType}
          customMapStyle={customMapStyle}
          userInterfaceStyle={isDark ? 'dark' : 'light'}
          initialRegion={initialRegion}
          showsUserLocation={Boolean(location)}
          showsMyLocationButton={false}
          minZoomLevel={MAP_MIN_ZOOM}
          maxZoomLevel={MAP_MAX_ZOOM}
          // onPanDrag solo se dispara con el gesto de arrastre del usuario → colapsa el buscador.
          onPanDrag={() => onInteractionStart?.()}
          onRegionChangeComplete={(region) => {
            // Fin de movimiento (gesto o programático): restaura el buscador si estaba colapsado.
            onInteractionEnd?.();
            onRegionChange?.({
              latitude: region.latitude,
              longitude: region.longitude,
              latitudeDelta: region.latitudeDelta,
              longitudeDelta: region.longitudeDelta,
            });
          }}
          onPress={(event) => {
            // Al tocar un marcador/callout (p. ej. el nombre de una parada) el evento no trae
            // `coordinate`; solo se propaga el clic al mapa cuando es sobre el terreno.
            const coordinate = event.nativeEvent.coordinate;
            if (coordinate) {
              onMapClick?.({ latitude: coordinate.latitude, longitude: coordinate.longitude });
            }
          }}
        >
          {routeCoordinates.length > 0 && (
            <>
              {enablePolylineHitArea && (
                <Polyline
                  coordinates={routeCoordinates}
                  strokeColor="transparent"
                  strokeWidth={ROUTE_POLYLINE_HIT_AREA_WIDTH}
                  lineCap="round"
                  lineJoin="round"
                  tappable
                  onPress={(event) => {
                    const coordinate = event.nativeEvent.coordinate;
                    if (coordinate) {
                      onPolylineTap?.({ latitude: coordinate.latitude, longitude: coordinate.longitude });
                    }
                  }}
                />
              )}
              {/* Casing: borde oscuro y translúcido debajo de la línea principal, resalta el
                  trazado sobre el mapa base (patrón Rome2Rio/Citymapper). */}
              <Polyline
                coordinates={routeCoordinates}
                strokeColor="rgba(15, 23, 42, 0.35)"
                strokeWidth={ROUTE_POLYLINE_VISIBLE_WIDTH + 5}
                lineCap="round"
              />
              <Polyline
                coordinates={routeCoordinates}
                strokeColor={TRIP_SEGMENT_COLORS.bus1}
                strokeWidth={ROUTE_POLYLINE_VISIBLE_WIDTH}
                lineCap="round"
                lineDashPattern={[]}
              />
            </>
          )}

          {routeOrigin && (
            <Marker coordinate={routeOrigin} pinColor="#22C55E" title={routeOrigin.address || t('map.markerOrigin')} />
          )}

          {routeDestination && (
            <Marker
              coordinate={routeDestination}
              // Cuando este punto es la parada de BAJADA de un viaje activo (routeDestinationLabel
              // presente) se usa un color propio (naranja intenso), distinto del azul del trazado
              // de bus y del gris de la caminata, para que se distinga de un vistazo cuál es la
              // parada donde el pasajero debe bajarse.
              pinColor={routeDestinationLabel ? '#EA580C' : '#EF4444'}
              title={routeDestinationLabel || routeDestination.address || t('map.markerDestination')}
              zIndex={10}
            />
          )}

          {transferRouteCoordinates && transferRouteCoordinates.length > 0 && (
            <>
              <Polyline
                coordinates={transferRouteCoordinates}
                strokeColor="rgba(15, 23, 42, 0.35)"
                strokeWidth={ROUTE_POLYLINE_VISIBLE_WIDTH + 5}
                lineCap="round"
              />
              <Polyline
                coordinates={transferRouteCoordinates}
                strokeColor={TRIP_SEGMENT_COLORS.bus2}
                strokeWidth={ROUTE_POLYLINE_VISIBLE_WIDTH}
                lineCap="round"
                lineDashPattern={[]}
              />
            </>
          )}

          {secondTransferRouteCoordinates && secondTransferRouteCoordinates.length > 0 && (
            <>
              <Polyline
                coordinates={secondTransferRouteCoordinates}
                strokeColor="rgba(15, 23, 42, 0.35)"
                strokeWidth={ROUTE_POLYLINE_VISIBLE_WIDTH + 5}
                lineCap="round"
              />
              <Polyline
                coordinates={secondTransferRouteCoordinates}
                strokeColor={TRIP_SEGMENT_COLORS.bus3}
                strokeWidth={ROUTE_POLYLINE_VISIBLE_WIDTH}
                lineCap="round"
                lineDashPattern={[]}
              />
            </>
          )}

          {(transferWalkCoordinates ?? []).map((coordinates, index) =>
            coordinates.length > 0 ? (
              <Polyline
                key={`transfer-walk-${index}`}
                coordinates={coordinates}
                strokeColor={index === 0 ? TRIP_SEGMENT_COLORS.transferWalk1 : TRIP_SEGMENT_COLORS.transferWalk2}
                strokeWidth={3}
                lineDashPattern={[2, 4]}
              />
            ) : null
          )}

          {etaCoordinates.length > 0 && (
            // Hoy este slot se usa como la caminata final (parada de bajada → destino real).
            <Polyline
              coordinates={etaCoordinates}
              strokeColor={TRIP_SEGMENT_COLORS.finalWalk}
              strokeWidth={3}
              lineDashPattern={[2, 4]}
            />
          )}

          {originWalkCoordinates && originWalkCoordinates.length > 0 && (
            <Polyline
              coordinates={originWalkCoordinates}
              strokeColor={TRIP_SEGMENT_COLORS.originWalk}
              strokeWidth={3}
              lineDashPattern={[2, 4]}
            />
          )}

          {/* Indicador de inicio/fin de cada tramo del viaje activo (mismo estilo visual que las
              paradas públicas: círculo blanco con borde de color), coloreado con el color propio
              de ESE tramo — permite ver de un vistazo dónde empieza y termina cada tramo. */}
          {(tripSegmentMarkers ?? []).flatMap((segment) => [
            { key: `${segment.id}-start`, coordinate: segment.start, color: segment.color },
            { key: `${segment.id}-end`, coordinate: segment.end, color: segment.color },
          ]).map((point) => (
            <Marker
              key={point.key}
              coordinate={{ latitude: point.coordinate.latitude, longitude: point.coordinate.longitude }}
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges={false}
            >
              <View style={[styles.stopMarker, { borderColor: point.color }]}>
                <View style={[styles.stopMarkerDot, { backgroundColor: point.color }]} />
              </View>
            </Marker>
          ))}

          {/* Paradas públicas: puntos fijos con su nombre (dónde subir/bajar). No es el bus. */}
          {(stops ?? []).map((stop) => {
            const isSelected = focusedStop?.id === stop.id;
            const isAlightStop = alightStopId === stop.id;
            const wasSelected = previousFocusedStopIdRef.current === stop.id;
            return (
              <Marker
                key={`stop-${stop.id}`}
                coordinate={{ latitude: stop.latitude, longitude: stop.longitude }}
                title={isAlightStop ? t('map.markerAlightStop') : stop.name}
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={isSelected || wasSelected || isAlightStop}
                zIndex={isAlightStop ? 10 : undefined}
                onPress={() => {
                  mapRef.current?.animateToRegion(
                    { latitude: stop.latitude, longitude: stop.longitude, ...STOP_FOCUS_DELTA },
                    500
                  );
                  onStopPress?.(stop.id);
                }}
              >
                {/* La parada de BAJADA usa el mismo tamaño de punto que el resto (visible a
                    cualquier zoom, igual que las demás paradas), solo con color propio (naranja)
                    para distinguirla; cambia automáticamente si `alightStopId` cambia. */}
                <View
                  style={[
                    styles.stopMarker,
                    isSelected && styles.stopMarkerSelected,
                    isAlightStop && styles.stopMarkerAlight,
                  ]}
                >
                  <View
                    style={[
                      styles.stopMarkerDot,
                      isSelected && styles.stopMarkerDotSelected,
                      isAlightStop && styles.stopMarkerDotAlight,
                    ]}
                  />
                </View>
                {/* Callout explícito: el marcador usa un ícono propio (no el pin por defecto), así
                    que se garantiza que el nombre se vea al tocarlo en vez de depender del callout
                    implícito de `title` (menos fiable con marcadores de contenido personalizado). */}
                <Callout tooltip={false}>
                  <View style={styles.stopCallout}>
                    <Text style={styles.stopCalloutText}>{stop.name}</Text>
                  </View>
                </Callout>
              </Marker>
            );
          })}

          {(legLabels ?? []).map((label) => (
            <Marker
              key={`leg-${label.order}`}
              coordinate={{ latitude: label.latitude, longitude: label.longitude }}
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges={false}
            >
              <View style={styles.legBadge}>
                <Text style={styles.legBadgeText}>{label.order}</Text>
              </View>
            </Marker>
          ))}

          {location && (
            <Marker coordinate={location} pinColor="#0EA5E9" title={t('map.markerYourLocation')} />
          )}

          {manualOrigin && (
            <Marker coordinate={manualOrigin} pinColor="#F59E0B" title={t('map.markerPinnedOrigin')} />
          )}

          {manualDestination && (
            <Marker coordinate={manualDestination} pinColor="#E65100" title={t('map.markerPinnedDestination')} />
          )}

          {/* La ubicación del bus no se dibuja: solo se usa internamente para el ETA. */}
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
  legBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#475569',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  legBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  // Tamaño del contenedor SIEMPRE fijo (seleccionado o no): cambiar el tamaño junto con
  // `tracksViewChanges` hace que react-native-maps tome el snapshot antes de medir el nuevo
  // layout y el ícono "salta" a una esquina. Solo colores cambian entre estados.
  stopMarker: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#0EA5E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopMarkerSelected: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  stopMarkerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#0F766E',
  },
  stopMarkerDotSelected: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
  },
  stopMarkerAlight: {
    borderColor: '#EA580C',
    backgroundColor: '#FFF7ED',
  },
  stopMarkerDotAlight: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EA580C',
  },
  stopCallout: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    minWidth: 80,
  },
  stopCalloutText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1F2937',
  },
});

export default OpenFreeMapView;
