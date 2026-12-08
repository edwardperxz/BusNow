import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import MapView, { Callout, Marker, Polyline, Region } from 'react-native-maps';

import { useSettings } from '../../../context/SettingsContext';
import type { OpenFreeMapHandle, OpenFreeMapViewProps, TripMapSegment } from './OpenFreeMapView.types';
import MapSkeleton, { useMapReady } from './MapSkeleton';
import { polylineMidpoint, isRenderableCoordinate, sanitizeCoordinates } from '../../../utils/geo';
import { getTheme, MapTrace } from '../../../styles/colors';
import { withAlpha } from '../utils/colorAlpha';
import {
  ROUTE_POLYLINE_VISIBLE_WIDTH,
  ROUTE_POLYLINE_HIT_AREA_WIDTH,
  ROUTE_POLYLINE_SELECTED_WIDTH,
  ROUTE_POLYLINE_CASING_COLOR,
  ROUTE_POLYLINE_CASING_EXTRA_WIDTH,
  SEGMENT_DIMMED_OPACITY,
  WALK_LINE_WIDTH,
  WALK_LINE_SELECTED_WIDTH,
  getWalkDashPattern,
  SEGMENT_CALLOUT,
  MAP_MIN_ZOOM,
  STOPS_MIN_ZOOM,
  STOPS_MAX_LATITUDE_DELTA,
  MAP_MAX_DELTA,
  MAP_MAX_ZOOM,
  DARK_MAP_STYLE,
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

// Referencia estable para los props opcionales de coordenadas: evita que un `[]` nuevo en cada
// render reinicie los efectos de encuadre.
const EMPTY_COORDINATES: never[] = [];

/** Respiro para agrupar las llegadas escalonadas de geometría antes de encuadrar (ms). */
const BOUNDS_SETTLE_MS = 180;

/** Margen alrededor del viaje al encuadrarlo: 1 = pegado a los extremos. */
const FIT_MARGIN_FACTOR = 1.35;
/**
 * Sesgo del centro hacia el sur, en fracción del alto encuadrado. Sube el trazado en pantalla para
 * que no quede debajo de la tarjeta del viaje — es lo que antes hacía el `bottom` del `edgePadding`.
 */
const FIT_BOTTOM_BIAS = 0.12;
/** Encuadre mínimo (~500 m): evita quedarse pegadísimo a un viaje muy corto. */
const FIT_MIN_DELTA = 0.005;

/**
 * Encuadra un conjunto de puntos moviendo la cámara.
 *
 * NO usa `fitToCoordinates` a propósito. Esa API delega en el motor nativo la resolución de un
 * rectángulo con márgenes (`newLatLngBounds` en Google Maps, `setVisibleMapRect:edgePadding:` en
 * MapKit), y ambos abortan el PROCESO —sin excepción de JavaScript que se pueda atrapar— ante casos
 * que desde aquí no se pueden descartar del todo: rectángulo de área cero, márgenes mayores que la
 * vista, o la vista aún sin medir. Justo el momento en que la app se cerraba era el arranque de ese
 * encuadre.
 *
 * `animateToRegion` no resuelve nada: recibe centro y amplitud ya calculados y mueve la cámara. Es
 * la misma llamada que este archivo ya usa para centrar en el usuario o en una parada, así que está
 * probada en esta app. El margen y el hueco de la tarjeta se calculan aquí, en JavaScript, donde un
 * error es un error y no una caída.
 */
function safeFit(
  map: MapView | null,
  coordinates: Array<{ latitude: number; longitude: number }>,
  options: { animated: boolean; coveredFraction?: number }
): void {
  const clean = sanitizeCoordinates(coordinates);
  if (!map || clean.length === 0) {
    return;
  }

  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let minLng = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  for (const point of clean) {
    if (point.latitude < minLat) minLat = point.latitude;
    if (point.latitude > maxLat) maxLat = point.latitude;
    if (point.longitude < minLng) minLng = point.longitude;
    if (point.longitude > maxLng) maxLng = point.longitude;
  }

  // Amplitud con margen, nunca por debajo del mínimo: un viaje de una manzana no debe dejar la
  // cámara pegada al suelo, y una amplitud cero no es una región válida.
  // Parte de abajo tapada por la tarjeta (acotada para que la región siga siendo razonable).
  const covered = Math.max(0, Math.min(0.5, options.coveredFraction ?? 0));
  const latitudeDelta = Math.min(
    MAP_MAX_DELTA,
    Math.max(FIT_MIN_DELTA, ((maxLat - minLat) * FIT_MARGIN_FACTOR) / (1 - covered))
  );
  const longitudeDelta = Math.min(
    MAP_MAX_DELTA,
    Math.max(FIT_MIN_DELTA, (maxLng - minLng) * FIT_MARGIN_FACTOR)
  );

  const region = {
    // El centro baja un poco para que el trazado suba en pantalla y la tarjeta no lo tape.
    latitude: (minLat + maxLat) / 2 - latitudeDelta * Math.max(FIT_BOTTOM_BIAS, covered / 2),
    longitude: (minLng + maxLng) / 2,
    latitudeDelta,
    longitudeDelta,
  };

  // Última comprobación antes de cruzar al lado nativo: si algo de esto no es un número, no se
  // envía. `animateToRegion` con un NaN también tumba el proceso.
  if (
    !Number.isFinite(region.latitude) ||
    !Number.isFinite(region.longitude) ||
    !Number.isFinite(region.latitudeDelta) ||
    !Number.isFinite(region.longitudeDelta) ||
    !isRenderableCoordinate(region)
  ) {
    return;
  }

  map.animateToRegion(region, options.animated ? 600 : 0);
}

/**
 * Burbuja de tiempo/distancia sobre el trazado. Va en su propio componente por el baile de
 * `tracksViewChanges`: react-native-maps toma una foto del contenido y la cachea, así que hay que
 * dejarlo en `true` hasta que el texto está pintado y bajarlo después — mantenerlo siempre en
 * `true` obliga al mapa a re-fotografiar el marcador en cada frame.
 */
function SegmentCalloutMarker({
  callout,
  onPress,
}: {
  callout: NonNullable<OpenFreeMapViewProps['segmentCallout']>;
  onPress: () => void;
}) {
  const [tracksViewChanges, setTracksViewChanges] = useState(true);

  useEffect(() => {
    setTracksViewChanges(true);
    const timer = setTimeout(() => setTracksViewChanges(false), 350);
    return () => clearTimeout(timer);
  }, [callout.text, callout.color]);

  return (
    <Marker
      coordinate={callout.coordinate}
      // Abajo-centro. `anchor` se expresa en fracción del propio marcador y AMBOS motores nativos
      // (MapKit y Google Maps) lo documentan dentro de [0,1]: salirse de ese rango es territorio sin
      // definir. La separación respecto al punto tocado se consigue con el margen inferior del
      // contenido, que sí es un desplazamiento legítimo.
      anchor={{ x: 0.5, y: 1 }}
      tracksViewChanges={tracksViewChanges}
      zIndex={20}
      onPress={onPress}
    >
      {/* El relleno inferior forma parte del marcador: con el ancla abajo es lo que levanta la
          burbuja por encima del punto tocado en lugar de taparlo. */}
      <View style={styles.segmentCalloutWrapper}>
        <View style={styles.segmentCallout}>
          <View style={[styles.segmentCalloutAccent, { backgroundColor: callout.color }]} />
          <Text style={styles.segmentCalloutText} numberOfLines={1}>
            {callout.text}
          </Text>
        </View>
      </View>
    </Marker>
  );
}

const OpenFreeMapView = forwardRef<OpenFreeMapHandle, OpenFreeMapViewProps>(
  (
    {
      initialCenter,
      initialFocus,
      location,
      routeCoordinates = EMPTY_COORDINATES,
      segments,
      selectedSegmentId,
      onSegmentPress,
      segmentCallout,
      boundsCoordinates,
      bottomInset = 0,
      stops,
      incidents,
      focusedStop,
      alightStopId,
      onStopPress,
      selectedPlace,
      routeOrigin,
      routeDestination,
      routeDestinationLabel,
      manualOrigin,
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
    const colors = getTheme(isDark);
    const isHybrid = mapType === 'hybrid';
    const casingColor = isHybrid || isDark ? MapTrace.casingOnDark : ROUTE_POLYLINE_CASING_COLOR;
    // Hay algo trazado en el mapa: el viaje por tramos o el trazado simple de una ruta. Mientras lo
    // haya, los encuadres automáticos de "centrar en el usuario"/"centrar en el lugar" ceden el paso.
    const hasActiveTrace = (segments?.length ?? 0) > 0 || routeCoordinates.length >= 2;
    // El estilo oscuro (customMapStyle) solo aplica al mapa Estándar (Google Maps): en híbrido
    // (satélite) no tiene efecto. En Apple Maps (iOS) el aspecto lo controla userInterfaceStyle.
    const customMapStyle = isDark && mapType === 'standard' ? DARK_MAP_STYLE : undefined;
    const mapRef = useRef<MapView>(null);
    const [mapReady, markMapReady] = useMapReady();
    // El mapa se centra en la ubicación del usuario UNA sola vez, cuando el GPS resuelve al arrancar.
    const hasCenteredOnUserRef = useRef(false);
    // Solo la parada recién (de)seleccionada necesita `tracksViewChanges` para repintar su color;
    // el resto se mantiene en `false` para no penalizar el rendimiento con muchas paradas.
    const previousFocusedStopIdRef = useRef<string | null>(null);
    const [showAllStops, setShowAllStops] = useState(
      Boolean(initialFocus && initialFocus.zoom >= STOPS_MIN_ZOOM)
    );
    const { height: windowHeight } = useWindowDimensions();
    const coveredFraction = windowHeight > 0 ? bottomInset / windowHeight : 0;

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
      if (!location || !mapRef.current || hasCenteredOnUserRef.current || !isRenderableCoordinate(location)) {
        return;
      }
      if (selectedPlace || hasActiveTrace) {
        hasCenteredOnUserRef.current = true;
        return;
      }
      hasCenteredOnUserRef.current = true;
      mapRef.current.animateToRegion(
        { latitude: location.latitude, longitude: location.longitude, ...MAP_DELTA },
        600
      );
    }, [location, selectedPlace, hasActiveTrace]);

    useImperativeHandle(ref, () => ({
      centerOnUser: () => {
        if (!location || !mapRef.current || !isRenderableCoordinate(location)) {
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
      // `options.padding` se ignora: el margen ya no se delega al motor nativo, lo aplica `safeFit`
      // como factor sobre la amplitud de la región. Se mantiene en el tipo por compatibilidad con
      // los llamantes y con la variante web.
      fitToCoordinates: (coordinates) => {
        safeFit(mapRef.current, coordinates, { animated: true, coveredFraction });
      },
    }));

    useEffect(() => {
      if (!selectedPlace || !mapRef.current || !isRenderableCoordinate(selectedPlace)) {
        return;
      }

      // Si hay una ruta trazada, el encuadre de la ruta tiene prioridad sobre centrar el lugar.
      if (hasActiveTrace) {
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
    }, [selectedPlace, hasActiveTrace]);

    // Encuadra el viaje completo: ruta de bus + destino seleccionado. Usa `boundsCoordinates`
    // (trazado COMPLETO, sin recortar por la animación de dibujado progresivo) cuando se provee,
    // para que el zoom no vibre mientras el trazo se dibuja tramo por tramo; si no se provee, cae
    // en el comportamiento anterior (usar directamente las coordenadas de render).
    // Con enfoque fijo (detalle de ruta) se omite: el mapa se queda en la primera parada.
    const routeBoundsPoints = useMemo(
      () => boundsCoordinates ?? routeCoordinates,
      [boundsCoordinates, routeCoordinates]
    );

    // Trazado de ruta suelta (modo exploración), saneado antes de llegar a las polilíneas nativas
    // por el mismo motivo que los tramos del viaje: una coordenada imposible tumba el proceso.
    // `sanitizeCoordinates` devuelve el mismo array si no sobra nada, así que no rompe la identidad
    // de la prop ni obliga al mapa a reprocesar el trazado.
    const safeRouteCoordinates = useMemo(() => sanitizeCoordinates(routeCoordinates), [routeCoordinates]);

    // Tramos dibujables, con el SELECCIONADO al final: en Android `Polyline.zIndex` no se respeta,
    // así que el resalte depende del orden de render.
    const orderedSegments = useMemo(() => {
      const drawable = (segments ?? [])
        .map((segment) => {
          const coordinates = sanitizeCoordinates(segment.coordinates);
          return coordinates === segment.coordinates ? segment : { ...segment, coordinates };
        })
        .filter((segment) => segment.coordinates.length >= 2);
      if (!selectedSegmentId) {
        return drawable;
      }
      return [
        ...drawable.filter((segment) => segment.id !== selectedSegmentId),
        ...drawable.filter((segment) => segment.id === selectedSegmentId),
      ];
    }, [segments, selectedSegmentId]);

    // Número de orden y extremos de cada tramo: se posicionan con las coordenadas COMPLETAS para
    // que no se desplacen mientras la línea se dibuja.
    //
    // El memo se ancla a una CLAVE del trazado completo, no al array `segments`: durante el dibujado
    // progresivo llega un `segments` nuevo en cada paso, pero las coordenadas completas no cambian.
    // Sin la clave, todos estos marcadores se remontaban decenas de veces por segundo — que es lo
    // más caro que se puede hacer en un mapa nativo.
    const annotationsKey = (segments ?? [])
      .map((segment) => {
        const points = segment.fullCoordinates ?? segment.coordinates;
        return `${segment.id}:${segment.color}:${segment.order}:${points.length}`;
      })
      .join('|');

    const segmentAnnotations = useMemo(
      () =>
        (segments ?? [])
          .map((segment) => {
            // Saneado OBLIGATORIO, igual que en `orderedSegments`: los extremos y el punto medio
            // acaban en marcadores nativos, y una coordenada fuera del planeta (en la BD hay paradas
            // con la longitud sin punto decimal) no lanza un error de JavaScript — tira el proceso.
            // Ver `isRenderableCoordinate` en utils/geo.
            const points = sanitizeCoordinates(segment.fullCoordinates ?? segment.coordinates);
            if (points.length < 2) {
              return null;
            }
            const midpoint = polylineMidpoint(points);
            return {
              id: segment.id,
              color: segment.color,
              order: segment.order,
              midpoint,
              start: points[0],
              end: points[points.length - 1],
            };
          })
          .filter((annotation): annotation is NonNullable<typeof annotation> => annotation !== null),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [annotationsKey]
    );

    const renderSegment = (segment: TripMapSegment) => {
      const isSelected = selectedSegmentId === segment.id;
      const isDimmed = Boolean(selectedSegmentId) && !isSelected;
      const isBus = segment.kind === 'bus';
      const lineColor = !isBus && isHybrid ? MapTrace.walkOnImagery : segment.color;
      const strokeColor = isDimmed ? withAlpha(lineColor, SEGMENT_DIMMED_OPACITY) : lineColor;
      // El trazo aún se está dibujando: sus coordenadas son un recorte del trazado completo. La
      // capa transparente de toque se omite mientras tanto — es invisible, no se puede tocar un
      // tramo a medio dibujar y duplicaba los puntos enviados al mapa en cada paso.
      const isDrawing = Boolean(segment.fullCoordinates) && segment.coordinates !== segment.fullCoordinates;
      const width = isBus
        ? isSelected
          ? ROUTE_POLYLINE_SELECTED_WIDTH
          : ROUTE_POLYLINE_VISIBLE_WIDTH
        : isSelected
        ? WALK_LINE_SELECTED_WIDTH
        : WALK_LINE_WIDTH;

      return (
        <React.Fragment key={`segment-${segment.id}`}>
          {onSegmentPress && !isDrawing ? (
            <Polyline
              coordinates={segment.coordinates}
              strokeColor="transparent"
              strokeWidth={ROUTE_POLYLINE_HIT_AREA_WIDTH}
              lineCap="round"
              lineJoin="round"
              tappable
              onPress={(event) => {
                // El punto tocado ancla la burbuja de tiempo/distancia justo donde el usuario
                // puso el dedo, no en el centro del tramo.
                const coordinate = event.nativeEvent?.coordinate;
                onSegmentPress(
                  segment.id,
                  coordinate
                    ? { latitude: coordinate.latitude, longitude: coordinate.longitude }
                    : undefined
                );
              }}
            />
          ) : null}
          {isBus ? (
            <Polyline
              coordinates={segment.coordinates}
              strokeColor={isDimmed ? withAlpha(casingColor, SEGMENT_DIMMED_OPACITY) : casingColor}
              strokeWidth={width + ROUTE_POLYLINE_CASING_EXTRA_WIDTH}
              lineCap="round"
              lineJoin="round"
            />
          ) : null}
          <Polyline
            coordinates={segment.coordinates}
            strokeColor={strokeColor}
            strokeWidth={width}
            lineCap="round"
            lineJoin="round"
            // Caminata: cadena de puntos separados (estilo Google Maps). El patrón se deriva del
            // grosor, así que al seleccionar el tramo los puntos crecen sin apelotonarse.
            lineDashPattern={isBus ? undefined : getWalkDashPattern(Platform.OS, width)}
          />
        </React.Fragment>
      );
    };
    // Encuadre agrupado. Los tramos del viaje resuelven su geometría uno a uno (cada uno con su
    // petición a OSRM), así que los límites cambian varias veces seguidas en el primer segundo. Sin
    // agrupar, cada llegada lanzaba su propio `fitToCoordinates` animado y el mapa se pasaba ese
    // segundo saltando de encuadre en encuadre. Con un respiro corto se hace UN solo encuadre, ya
    // con todos los tramos resueltos.
    useEffect(() => {
      if (!mapRef.current || routeBoundsPoints.length < 2 || initialFocus) {
        return;
      }

      const timer = setTimeout(() => {
        const focusPoints = [
          ...routeBoundsPoints,
          // El indicador "bájate aquí" (parada real, no el fin del trazo dibujado) SIEMPRE debe
          // quedar dentro del encuadre: sin esto, cuando la parada real cae unos metros fuera del
          // trazo (por la proyección sobre la carretera), el mapa se ajusta tan de cerca que el
          // marcador queda fuera de vista y hay que alejar el zoom a mano para verlo.
          ...(routeDestination ? [routeDestination] : []),
          ...(passengerPoint ? [passengerPoint] : []),
        ];
        safeFit(mapRef.current, focusPoints, { animated: true, coveredFraction });
      }, BOUNDS_SETTLE_MS);

      return () => clearTimeout(timer);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [routeBoundsPoints, routeDestination, passengerPoint, initialFocus, coveredFraction]);

    // Centra el mapa en la parada seleccionada (p. ej. al tocarla en la lista de paradas).
    useEffect(() => {
      if (focusedStop && mapRef.current && isRenderableCoordinate(focusedStop)) {
        mapRef.current.animateToRegion(
          { latitude: focusedStop.latitude, longitude: focusedStop.longitude, ...STOP_FOCUS_DELTA },
          500
        );
      }
      // Se actualiza tras el render para que ese mismo ciclo aún trate a la parada anterior como
      // "recién deseleccionada" (tracksViewChanges) y repinte su color de vuelta al normal.
      previousFocusedStopIdRef.current = focusedStop?.id ?? null;
    }, [focusedStop]);

    // Origen fijado a dedo sobre el mapa: se centra ahí. Si ya hay un viaje trazado manda su
    // encuadre — si no, las dos animaciones se pisaban y el mapa acababa donde ganara la carrera.
    useEffect(() => {
      if (!mapRef.current || !manualOrigin || !isRenderableCoordinate(manualOrigin) || hasActiveTrace) {
        return;
      }

      mapRef.current.animateToRegion(
        { latitude: manualOrigin.latitude, longitude: manualOrigin.longitude, ...MAP_DELTA },
        650
      );
      // `hasActiveTrace` solo decide si este encuadre puntual procede; no debe relanzarlo.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [manualOrigin]);

    return (
      <View style={styles.container}>
        <MapView
          ref={mapRef}
          // Android avisa "listo" antes de pintar las calles; `onMapLoaded` llega ya pintado.
          onMapReady={Platform.OS === 'android' ? undefined : markMapReady}
          onMapLoaded={markMapReady}
          style={styles.map}
          mapType={mapType}
          customMapStyle={customMapStyle}
          userInterfaceStyle={isDark ? 'dark' : 'light'}
          initialRegion={initialRegion}
          showsUserLocation={Boolean(location)}
          showsMyLocationButton={false}
          minZoomLevel={MAP_MIN_ZOOM}
          maxZoomLevel={MAP_MAX_ZOOM}
          // Movimiento simple, en dos dimensiones: solo mover y hacer zoom. Girar e inclinar el
          // mapa se activaban sin querer con dos dedos y dejaban el norte torcido, obligando al
          // usuario a recolocarlo a mano; para consultar un itinerario no aportan nada.
          rotateEnabled={false}
          pitchEnabled={false}
          // Al tocar una parada, Android desplazaba el mapa por su cuenta para centrar el marcador:
          // el encuadre ya lo decide `onStopPress`, así que ese salto extra sobraba.
          moveOnMarkerPress={false}
          // Botones de "abrir en Google Maps"/"cómo llegar" de Android: no son parte de esta pantalla.
          toolbarEnabled={false}
          // onPanDrag solo se dispara con el gesto de arrastre del usuario → colapsa el buscador.
          onPanDrag={() => onInteractionStart?.()}
          onRegionChangeComplete={(region) => {
            // Fin de movimiento (gesto o programático): restaura el buscador si estaba colapsado.
            onInteractionEnd?.();
            setShowAllStops(region.latitudeDelta <= STOPS_MAX_LATITUDE_DELTA);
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
          {/* Trazado del viaje: un tramo por polilínea, con identidad y color propios. */}
          {orderedSegments.map(renderSegment)}

          {/* Trazado simple de UNA ruta (exploración/detalle): solo cuando no hay viaje activo. */}
          {orderedSegments.length === 0 && safeRouteCoordinates.length > 0 && (
            <>
              {enablePolylineHitArea && (
                <Polyline
                  coordinates={safeRouteCoordinates}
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
              {/* Casing: borde debajo de la línea principal que la separa del mapa base
                  (patrón Rome2Rio/Citymapper): oscuro sobre el mapa claro, blanco sobre el resto. */}
              <Polyline
                coordinates={safeRouteCoordinates}
                strokeColor={casingColor}
                strokeWidth={ROUTE_POLYLINE_VISIBLE_WIDTH + ROUTE_POLYLINE_CASING_EXTRA_WIDTH}
                lineCap="round"
              />
              <Polyline
                coordinates={safeRouteCoordinates}
                strokeColor={MapTrace.bus[0]}
                strokeWidth={ROUTE_POLYLINE_VISIBLE_WIDTH}
                lineCap="round"
              />
            </>
          )}

          {isRenderableCoordinate(routeOrigin) && routeOrigin && (
            <Marker coordinate={routeOrigin} pinColor={MapTrace.originPin} title={routeOrigin.address || t('map.markerOrigin')} />
          )}

          {isRenderableCoordinate(routeDestination) && routeDestination && (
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

          {/* Indicador de inicio/fin de cada tramo del viaje activo (mismo estilo visual que las
              paradas públicas: círculo blanco con borde de color), coloreado con el color propio
              de ESE tramo — permite ver de un vistazo dónde empieza y termina cada tramo. */}
          {segmentAnnotations.flatMap((segment) => [
            { key: `${segment.id}-start`, coordinate: segment.start, color: segment.color },
            { key: `${segment.id}-end`, coordinate: segment.end, color: segment.color },
          ]).filter((point) => isRenderableCoordinate(point.coordinate)).map((point) => (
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
          {(stops ?? []).filter((stop) => isRenderableCoordinate(stop) && (showAllStops || stop.id === alightStopId || stop.id === focusedStop?.id)).map((stop) => {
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
                // Tocar una parada solo abre su nombre: la cámara NO se mueve. Acercar a nivel calle
                // aquí destrozaba el encuadre del itinerario (había que alejar a mano para volver a
                // ver el viaje) y encima se hacía aunque nadie escuchara la selección. Cuando la
                // parada se elige desde una LISTA sí hay que ir a buscarla, y de eso ya se encarga
                // el efecto de `focusedStop`.
                onPress={() => onStopPress?.(stop.id)}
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

          {/* Número de orden en el centro de cada tramo, con su color: relaciona el trazo con la
              fila correspondiente del itinerario. Al tocarlo se selecciona ese tramo. */}
          {segmentAnnotations.map((segment) =>
            isRenderableCoordinate(segment.midpoint) && segment.midpoint ? (
              <Marker
                key={`leg-${segment.id}`}
                coordinate={{ latitude: segment.midpoint.latitude, longitude: segment.midpoint.longitude }}
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={false}
                onPress={() => onSegmentPress?.(segment.id, segment.midpoint ?? undefined)}
              >
                <View style={[styles.legBadge, { backgroundColor: segment.color }]}>
                  <Text style={styles.legBadgeText}>{segment.order}</Text>
                </View>
              </Marker>
            ) : null
          )}

          {/* La ubicación del usuario la pinta el propio mapa (`showsUserLocation`): el punto azul
              del sistema, con su brújula y su halo de precisión. Antes se le clavaba encima un pin
              extra en la misma coordenada, así que salían dos "tú estás aquí" superpuestos. */}

          {(incidents ?? []).map((incident) => (
            <Marker
              key={`incident-${incident.id}`}
              coordinate={{ latitude: incident.latitude, longitude: incident.longitude }}
              pinColor="#EAB308"
              title={incident.title}
              description={incident.description}
            />
          ))}

          {isRenderableCoordinate(manualOrigin) && manualOrigin && (
            <Marker coordinate={manualOrigin} pinColor="#F59E0B" title={t('map.markerPinnedOrigin')} />
          )}

          {/* Tiempo y distancia del tramo tocado, en pequeño y sobre el punto exacto del toque.
              Va al final para quedar por encima del resto de marcadores. */}
          {segmentCallout && isRenderableCoordinate(segmentCallout.coordinate) ? (
            <SegmentCalloutMarker
              key={`callout-${segmentCallout.segmentId}`}
              callout={segmentCallout}
              onPress={() => onSegmentPress?.(segmentCallout.segmentId, segmentCallout.coordinate)}
            />
          ) : null}

          {/* La ubicación del bus no se dibuja: solo se usa internamente para el ETA. */}
        </MapView>
        {mapReady ? null : <MapSkeleton />}
      </View>
    );
  }
);

OpenFreeMapView.displayName = 'OpenFreeMapView';

/**
 * Memorizado: la pantalla del mapa se re-renderiza en cada paso del dibujado progresivo del viaje.
 * Con `React.memo`, los pasos en los que ninguna prop del mapa cambia (los que solo mueven estado
 * de los paneles) no llegan siquiera a tocar el mapa nativo.
 */
const MemoizedOpenFreeMapView = React.memo(OpenFreeMapView);
MemoizedOpenFreeMapView.displayName = 'OpenFreeMapView';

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
  segmentCalloutWrapper: {
    // Hueco entre la burbuja y el punto del trazado que describe.
    paddingBottom: 8,
  },
  segmentCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SEGMENT_CALLOUT.paddingHorizontal,
    paddingVertical: SEGMENT_CALLOUT.paddingVertical,
    borderRadius: SEGMENT_CALLOUT.borderRadius,
    backgroundColor: SEGMENT_CALLOUT.background,
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  segmentCalloutAccent: {
    width: SEGMENT_CALLOUT.accentWidth,
    alignSelf: 'stretch',
    borderRadius: SEGMENT_CALLOUT.accentWidth,
  },
  segmentCalloutText: {
    fontSize: SEGMENT_CALLOUT.fontSize,
    fontWeight: '600',
    color: SEGMENT_CALLOUT.textColor,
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

export default MemoizedOpenFreeMapView;
