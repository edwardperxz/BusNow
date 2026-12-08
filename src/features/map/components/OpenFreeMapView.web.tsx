import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import maplibregl from 'maplibre-gl';

import { useSettings } from '../../../context/SettingsContext';
import type { OpenFreeMapHandle, OpenFreeMapViewProps, TripMapSegment } from './OpenFreeMapView.types';
import MapSkeleton, { useMapReady } from './MapSkeleton';
import { getTheme, MapTrace } from '../../../styles/colors';
import { polylineMidpoint, isRenderableCoordinate, sanitizeCoordinates } from '../../../utils/geo';
import {
  ROUTE_POLYLINE_VISIBLE_WIDTH,
  ROUTE_POLYLINE_HIT_AREA_WIDTH,
  ROUTE_POLYLINE_SELECTED_WIDTH,
  ROUTE_POLYLINE_CASING_COLOR,
  ROUTE_POLYLINE_CASING_EXTRA_WIDTH,
  SEGMENT_DIMMED_OPACITY,
  WALK_LINE_WIDTH,
  WALK_LINE_SELECTED_WIDTH,
  WALK_DASH_WEB,
  SEGMENT_CALLOUT,
  MAP_MIN_ZOOM,
  STOPS_MIN_ZOOM,
  MAP_MAX_ZOOM,
  CHIRIQUI_BOUNDS,
  OPENFREEMAP_STYLE_URL_LIGHT,
  OPENFREEMAP_STYLE_URL_DARK,
} from '../constants';

// Nivel de zoom calle usado al centrar una parada seleccionada, más cercano que el encuadre normal.
const STOP_FOCUS_ZOOM = 17;

// Referencia estable para los props opcionales de coordenadas.
const EMPTY_COORDINATES: never[] = [];

// Respiro antes de encuadrar: los tramos del viaje resuelven su geometría uno por uno, así que sin
// esta espera el mapa encadenaría varias animaciones de cámara seguidas al trazar un destino.
const BOUNDS_SETTLE_MS = 180;

function ensureMapLibreCss() {
  if (typeof document === 'undefined') {
    return;
  }

  const id = 'maplibre-css';
  if (document.getElementById(id)) {
    return;
  }

  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = 'https://unpkg.com/maplibre-gl/dist/maplibre-gl.css';
  document.head.appendChild(link);
}

function toFeatureCollection(rawPoints: Array<{ latitude: number; longitude: number }>) {
  // Misma defensa que en la variante nativa: un punto fuera del planeta (una longitud guardada sin
  // punto decimal, por ejemplo) descuadra el encuadre entero del mapa.
  const points = sanitizeCoordinates(rawPoints);
  return {
    type: 'FeatureCollection' as const,
    features: points.length
      ? [
          {
            type: 'Feature' as const,
            geometry: {
              type: 'LineString' as const,
              coordinates: points.map((point) => [point.longitude, point.latitude]),
            },
            properties: {},
          },
        ]
      : [],
  };
}

/**
 * Tramos del viaje como una sola fuente GeoJSON: cada tramo lleva su color, tipo y estado de
 * selección en `properties`, de modo que las capas pintan y atenúan por dato (`['get', ...]`) sin
 * necesitar una fuente por tramo.
 */
function toSegmentFeatureCollection(segments: TripMapSegment[], selectedSegmentId: string | null | undefined) {
  const hasSelection = Boolean(selectedSegmentId);
  return {
    type: 'FeatureCollection' as const,
    features: segments
      .map((segment) => {
        const coordinates = sanitizeCoordinates(segment.coordinates);
        return coordinates === segment.coordinates ? segment : { ...segment, coordinates };
      })
      .filter((segment) => segment.coordinates.length >= 2)
      // El tramo seleccionado va al final: dentro de una capa, MapLibre dibuja las features en el
      // orden de la fuente, así que el resaltado queda por encima de los tramos atenuados.
      .slice()
      .sort((a, b) => Number(a.id === selectedSegmentId) - Number(b.id === selectedSegmentId))
      .map((segment) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'LineString' as const,
          coordinates: segment.coordinates.map((point) => [point.longitude, point.latitude]),
        },
        properties: {
          segmentId: segment.id,
          kind: segment.kind,
          color: segment.color,
          order: segment.order,
          selected: hasSelection && selectedSegmentId === segment.id,
          dimmed: hasSelection && selectedSegmentId !== segment.id,
        },
      })),
  };
}

function ensureGeoJsonSource(map: maplibregl.Map, id: string, data: GeoJSON.FeatureCollection) {
  const source = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
  if (source) {
    source.setData(data);
    return;
  }
  map.addSource(id, { type: 'geojson', data });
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
      onRegionChange,
      onMapClick,
      onInteractionStart,
      onInteractionEnd,
      enablePolylineHitArea,
      onPolylineTap,
    },
    ref
  ) => {
    const { t, theme } = useSettings();
    // El mapa Estándar alterna entre estilo claro y oscuro según el tema elegido en Ajustes.
    const styleUrl = theme === 'dark' ? OPENFREEMAP_STYLE_URL_DARK : OPENFREEMAP_STYLE_URL_LIGHT;
    const colors = getTheme(theme === 'dark');
    const casingColor = theme === 'dark' ? MapTrace.casingOnDark : ROUTE_POLYLINE_CASING_COLOR;
    const { width, height } = useWindowDimensions();
    const isLandscape = width > height;
    const webMinHeight = isLandscape ? 260 : 320;
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    const [mapReady, markMapReady] = useMapReady();
    const markersRef = useRef<Record<string, maplibregl.Marker | null>>({
      user: null,
      selectedPlace: null,
      origin: null,
      destination: null,
      manualOrigin: null,
    });
    // Último color aplicado a cada marcador simple: si cambia (p. ej. el destino pasa de "destino
    // genérico" a "parada de bajada"), se recrea el marcador en vez de solo mover su posición,
    // porque maplibregl.Marker no permite cambiar el color de un marcador ya creado.
    const markerColorsRef = useRef<Record<string, string>>({});
    // Marcadores numerados (uno por tramo del viaje); se recrean al cambiar legLabels.
    const legMarkersRef = useRef<maplibregl.Marker[]>([]);
    // Marcadores de paradas públicas (uno por parada); se recrean al cambiar `stops`.
    const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
    const incidentMarkersRef = useRef<maplibregl.Marker[]>([]);
    // Indicadores de inicio/fin de cada tramo del viaje activo; se recrean al cambiar `tripSegmentMarkers`.
    const tripSegmentMarkersRef = useRef<maplibregl.Marker[]>([]);
    // Burbuja de tiempo/distancia del tramo tocado; hay como mucho una.
    const segmentCalloutMarkerRef = useRef<maplibregl.Marker | null>(null);
    // Evita recentrar el mapa en cada actualización de buses; solo al cambiar destino/ruta.
    const lastCenterRef = useRef<string>('');
    // El mapa se centra en la ubicación del usuario UNA sola vez, cuando el GPS resuelve al arrancar.
    const hasCenteredOnUserRef = useRef(false);
    // Estilo actualmente aplicado al mapa: al cambiar el tema se llama a setStyle una sola vez.
    const appliedStyleRef = useRef(styleUrl);
    // Los listeners del área de toque de la ruta se registran una sola vez: en MapLibre las
    // suscripciones por capa persisten aunque la capa se recree tras un setStyle (cambio de tema).
    const hitAreaBoundRef = useRef(false);
    // Ídem para los listeners de los tramos del viaje (`trip-segment-hit-area`).
    const tripSegmentsBoundRef = useRef(false);

    // Callbacks del padre guardados en un ref: el mapa se crea una sola vez (al montar) y los
    // handlers leen siempre la última versión, sin recrear el mapa cuando cambian (evita el
    // teardown/rebuild completo del mapa en cada interacción → arranque y uso más fluidos).
    const callbacksRef = useRef({
      onRegionChange,
      onMapClick,
      onInteractionStart,
      onInteractionEnd,
      onPolylineTap,
      onSegmentPress,
    });
    callbacksRef.current = {
      onRegionChange,
      onMapClick,
      onInteractionStart,
      onInteractionEnd,
      onPolylineTap,
      onSegmentPress,
    };

    useImperativeHandle(ref, () => ({
      centerOnUser: () => {
        if (!mapRef.current || !location || !isRenderableCoordinate(location)) return;
        mapRef.current.easeTo({
          center: [location.longitude, location.latitude],
          zoom: 15,
          duration: 600,
        });
      },
      fitToCoordinates: (coordinates, options) => {
        const map = mapRef.current;
        const clean = sanitizeCoordinates(coordinates);
        if (!map || clean.length === 0) return;
        const bounds = new maplibregl.LngLatBounds();
        clean.forEach((point) => bounds.extend([point.longitude, point.latitude]));
        map.fitBounds(bounds, { padding: options?.padding ?? 90, maxZoom: 16, duration: 600 });
      },
    }));

    useEffect(() => {
      ensureMapLibreCss();
      if (!containerRef.current || mapRef.current) {
        return;
      }

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: styleUrl,
        center: initialFocus
          ? [initialFocus.longitude, initialFocus.latitude]
          : [initialCenter.longitude, initialCenter.latitude],
        zoom: initialFocus ? initialFocus.zoom : 12,
        minZoom: MAP_MIN_ZOOM,
        maxZoom: MAP_MAX_ZOOM,
        // Restringe el viewport a Chiriquí: el usuario no puede arrastrar el mapa fuera de la provincia.
        maxBounds: [
          [CHIRIQUI_BOUNDS.southWest.longitude, CHIRIQUI_BOUNDS.southWest.latitude],
          [CHIRIQUI_BOUNDS.northEast.longitude, CHIRIQUI_BOUNDS.northEast.latitude],
        ],
        // Movimiento simple, en dos dimensiones: solo mover y hacer zoom. Girar e inclinar el mapa
        // se activaban sin querer (botón derecho, dos dedos, ctrl+arrastre) y dejaban el norte
        // torcido; para consultar un itinerario no aportan nada.
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });

      // La rotación con dos dedos va aparte del gesto de zoom y hay que apagarla explícitamente.
      map.touchZoomRotate.disableRotation();

      mapRef.current = map;
      map.once('load', markMapReady);

      map.on('zoom', () => {
        const hidden = map.getZoom() < STOPS_MIN_ZOOM;
        stopMarkersRef.current.forEach((marker) => {
          const element = marker.getElement();
          if (!element.dataset.keep) {
            element.style.display = hidden ? 'none' : '';
          }
        });
      });

      map.on('moveend', () => {
        const onRegionChangeCb = callbacksRef.current.onRegionChange;
        if (!onRegionChangeCb) return;
        const center = map.getCenter();
        const bounds = map.getBounds();
        onRegionChangeCb({
          latitude: center.lat,
          longitude: center.lng,
          latitudeDelta: Math.abs(bounds.getNorth() - bounds.getSouth()),
          longitudeDelta: Math.abs(bounds.getEast() - bounds.getWest()),
        });
      });

      map.on('click', (event) => {
        // Un clic sobre el trazado del viaje llega también aquí: lo atiende el listener del tramo
        // (resaltar + burbuja), así que no debe interpretarse además como clic "sobre el mapa".
        // Se comprueba consultando lo que hay dibujado bajo el cursor, no por orden de listeners.
        if (map.getLayer('trip-segment-hit-area')) {
          const hits = map.queryRenderedFeatures(event.point, { layers: ['trip-segment-hit-area'] });
          if (hits.length > 0) {
            return;
          }
        }
        callbacksRef.current.onMapClick?.({ latitude: event.lngLat.lat, longitude: event.lngLat.lng });
      });

      // Arrastre del usuario para colapsar el buscador estilo Waze. Se usa SOLO `dragstart`/
      // `dragend` (específicos del gesto de pan): a diferencia de `move*`/`zoom*`, no se disparan
      // con los movimientos programáticos (easeTo/flyTo/fitBounds), evitando colapsos falsos al
      // recentrar tras elegir un destino.
      map.on('dragstart', () => callbacksRef.current.onInteractionStart?.());
      map.on('dragend', () => callbacksRef.current.onInteractionEnd?.());

      return () => {
        map.remove();
        mapRef.current = null;
      };
      // El mapa se crea una sola vez: `initialCenter` se lee al montar y luego se recentra en el
      // usuario mediante el efecto de abajo. Los callbacks se leen vía `callbacksRef`.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Centra el mapa en la ubicación del usuario una sola vez, cuando el GPS resuelve al arrancar.
    // No interfiere si ya hay un lugar/ruta activos (esos tienen su propio encuadre).
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !location || hasCenteredOnUserRef.current) {
        return;
      }
      if (selectedPlace || routeCoordinates.length >= 2) {
        hasCenteredOnUserRef.current = true;
        return;
      }
      hasCenteredOnUserRef.current = true;
      const centerOnLocation = () =>
        map.easeTo({ center: [location.longitude, location.latitude], zoom: 15, duration: 600 });
      if (map.isStyleLoaded()) {
        centerOnLocation();
      } else {
        map.once('load', centerOnLocation);
      }
    }, [location, selectedPlace, routeCoordinates]);

    const mapData = useMemo(
      () => ({
        routeData: toFeatureCollection(routeCoordinates),
        tripSegmentsData: toSegmentFeatureCollection(segments ?? [], selectedSegmentId),
      }),
      [routeCoordinates, segments, selectedSegmentId]
    );

    // Número de orden y extremos de cada tramo: se posicionan con las coordenadas COMPLETAS para
    // que no se desplacen mientras la línea se dibuja progresivamente.
    //
    // El memo se ancla a una CLAVE del trazado completo, no al array `segments`: durante el dibujado
    // progresivo llega un `segments` nuevo en cada paso, pero las coordenadas completas no cambian.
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
            // Saneado igual que en la variante nativa: en web una coordenada imposible no tumba el
            // proceso, pero manda el encuadre al otro lado del planeta y deja el marcador perdido.
            const points = sanitizeCoordinates(segment.fullCoordinates ?? segment.coordinates);
            const midpoint = polylineMidpoint(points);
            if (points.length < 2 || !midpoint) {
              return null;
            }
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

    /**
     * Ejecuta `action` en cuanto el estilo del mapa esté listo (las capas lo necesitan). Mientras el
     * estilo carga solo se guarda la ÚLTIMA acción pendiente y se suscribe un único `load`: si no,
     * cada cambio de datos previo a la carga apilaba un listener y al abrir el mapa se rehacía la
     * geometría tantas veces como actualizaciones hubieran llegado.
     */
    const pendingStyleActionRef = useRef<((map: maplibregl.Map) => void) | null>(null);
    const styleWaiterBoundRef = useRef(false);

    const whenStyleReady = useCallback((action: (map: maplibregl.Map) => void) => {
      const map = mapRef.current;
      if (!map) {
        return;
      }
      if (map.isStyleLoaded()) {
        action(map);
        return;
      }

      pendingStyleActionRef.current = action;
      if (styleWaiterBoundRef.current) {
        return;
      }
      styleWaiterBoundRef.current = true;
      map.once('load', () => {
        styleWaiterBoundRef.current = false;
        const pending = pendingStyleActionRef.current;
        pendingStyleActionRef.current = null;
        if (pending && mapRef.current) {
          pending(mapRef.current);
        }
      });
    }, []);

    // El trabajo del mapa está partido en pasos independientes (geometría, marcadores simples,
    // anotaciones de tramo, paradas, encuadre) y cada uno se reaplica SOLO cuando cambian sus
    // propios datos. Antes era un único bloque: cada paso del dibujado progresivo del viaje
    // destruía y recreaba todos los marcadores del mapa —números, extremos y una parada por punto
    // de la ruta— decenas de veces por segundo, y de ahí venía el tirón al trazar un destino.

    /**
     * Fuentes y capas del trazado. Actualizar la geometría es solo un `setData` sobre una fuente ya
     * existente, así que este paso sí puede correr en cada frame del dibujado sin coste apreciable.
     */
    const applyGeometry = useCallback(() => {
      whenStyleReady((map) => {
        ensureGeoJsonSource(map, 'route-source', mapData.routeData as unknown as GeoJSON.FeatureCollection);
        ensureGeoJsonSource(
          map,
          'trip-segments-source',
          mapData.tripSegmentsData as unknown as GeoJSON.FeatureCollection
        );

        // Capa invisible de detección de toques (debajo de la línea visible).
        if (enablePolylineHitArea && !map.getLayer('route-hit-area')) {
          map.addLayer({
            id: 'route-hit-area',
            type: 'line',
            source: 'route-source',
            paint: {
              'line-color': 'transparent',
              'line-width': ROUTE_POLYLINE_HIT_AREA_WIDTH,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });

          // Los listeners por capa se registran solo la primera vez (persisten tras setStyle).
          if (!hitAreaBoundRef.current) {
            hitAreaBoundRef.current = true;
            map.on('click', 'route-hit-area', (event) => {
              callbacksRef.current.onPolylineTap?.({
                latitude: event.lngLat.lat,
                longitude: event.lngLat.lng,
              });
            });

            map.on('mouseenter', 'route-hit-area', () => {
              map.getCanvas().style.cursor = 'pointer';
            });
            map.on('mouseleave', 'route-hit-area', () => {
              map.getCanvas().style.cursor = '';
            });
          }
        }

        // Casing: borde oscuro y translúcido debajo de cada línea principal, resalta el trazado
        // sobre el mapa base (patrón Rome2Rio/Citymapper). Se agrega ANTES de la línea principal
        // correspondiente para quedar debajo en el orden de dibujado de MapLibre.
        if (!map.getLayer('route-line-casing')) {
          map.addLayer({
            id: 'route-line-casing',
            type: 'line',
            source: 'route-source',
            paint: {
              'line-color': casingColor,
              'line-width': ROUTE_POLYLINE_VISIBLE_WIDTH + 5,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('route-line')) {
          map.addLayer({
            id: 'route-line',
            type: 'line',
            source: 'route-source',
            paint: {
              'line-color': MapTrace.bus[0],
              'line-width': ROUTE_POLYLINE_VISIBLE_WIDTH,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        // --- Tramos del viaje ---------------------------------------------------------------
        // Bus y caminata van en capas separadas porque MapLibre NO admite `line-dasharray`
        // data-driven: el patrón punteado de la caminata no puede salir de `properties`.
        if (!map.getLayer('trip-segment-casing')) {
          map.addLayer({
            id: 'trip-segment-casing',
            type: 'line',
            source: 'trip-segments-source',
            filter: ['==', ['get', 'kind'], 'bus'],
            paint: {
              'line-color': casingColor,
              'line-width': [
                'case',
                ['get', 'selected'],
                ROUTE_POLYLINE_SELECTED_WIDTH + ROUTE_POLYLINE_CASING_EXTRA_WIDTH,
                ROUTE_POLYLINE_VISIBLE_WIDTH + ROUTE_POLYLINE_CASING_EXTRA_WIDTH,
              ],
              'line-opacity': ['case', ['get', 'dimmed'], SEGMENT_DIMMED_OPACITY, 1],
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('trip-segment-bus')) {
          map.addLayer({
            id: 'trip-segment-bus',
            type: 'line',
            source: 'trip-segments-source',
            filter: ['==', ['get', 'kind'], 'bus'],
            paint: {
              'line-color': ['get', 'color'],
              'line-width': [
                'case',
                ['get', 'selected'],
                ROUTE_POLYLINE_SELECTED_WIDTH,
                ROUTE_POLYLINE_VISIBLE_WIDTH,
              ],
              'line-opacity': ['case', ['get', 'dimmed'], SEGMENT_DIMMED_OPACITY, 1],
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('trip-segment-walk')) {
          map.addLayer({
            id: 'trip-segment-walk',
            type: 'line',
            source: 'trip-segments-source',
            filter: ['==', ['get', 'kind'], 'walk'],
            paint: {
              'line-color': ['get', 'color'],
              'line-width': ['case', ['get', 'selected'], WALK_LINE_SELECTED_WIDTH, WALK_LINE_WIDTH],
              'line-opacity': ['case', ['get', 'dimmed'], SEGMENT_DIMMED_OPACITY, 1],
              // Trazo de longitud 0 + extremos redondeados = círculos: la cadena de puntos de
              // Google Maps. El patrón va en múltiplos del ancho, así que la separación se
              // mantiene proporcional cuando el tramo seleccionado engorda.
              'line-dasharray': [...WALK_DASH_WEB],
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        // Área de toque transparente, por ENCIMA de las líneas visibles: capta el clic aunque el
        // usuario no acierte los 8 px de la línea.
        if (!map.getLayer('trip-segment-hit-area')) {
          map.addLayer({
            id: 'trip-segment-hit-area',
            type: 'line',
            source: 'trip-segments-source',
            paint: {
              'line-color': 'transparent',
              'line-width': ROUTE_POLYLINE_HIT_AREA_WIDTH,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        // Listeners por capa: se registran UNA sola vez. Un `setStyle` (cambio de tema) borra las
        // capas pero conserva las suscripciones, así que volver a registrarlas las duplicaría.
        if (!tripSegmentsBoundRef.current) {
          tripSegmentsBoundRef.current = true;
          map.on('click', 'trip-segment-hit-area', (event) => {
            const segmentId = event.features?.[0]?.properties?.segmentId;
            if (typeof segmentId === 'string') {
              // Evita que el clic llegue también al `click` general del mapa (fijar origen manual).
              event.originalEvent?.stopPropagation();
              // El punto tocado ancla la burbuja de tiempo/distancia justo ahí.
              callbacksRef.current.onSegmentPress?.(segmentId, {
                latitude: event.lngLat.lat,
                longitude: event.lngLat.lng,
              });
            }
          });
          map.on('mouseenter', 'trip-segment-hit-area', () => {
            map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', 'trip-segment-hit-area', () => {
            map.getCanvas().style.cursor = '';
          });
        }

        // La ubicación del bus no se dibuja: solo se usa internamente para el ETA.
      });
    }, [whenStyleReady, mapData, casingColor, enablePolylineHitArea]);

    /**
     * Marcadores fijos (usuario, lugar buscado, origen, destino, origen manual). Se reutilizan
     * moviéndolos; solo se recrean si cambia su color, que `maplibregl.Marker` no deja modificar.
     */
    const applySimpleMarkers = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;

      {
        const markerConfigs: Array<{
          key: keyof typeof markersRef.current;
          point: { latitude: number; longitude: number } | null;
          color: string;
          title?: string;
        }> = [
          { key: 'user', point: location, color: '#0EA5E9', title: t('map.markerYourLocation') },
          {
            key: 'selectedPlace',
            point: selectedPlace ? { latitude: selectedPlace.latitude, longitude: selectedPlace.longitude } : null,
            color: '#0EA5E9',
            title: selectedPlace?.structured_formatting.main_text,
          },
          {
            key: 'origin',
            point: routeOrigin ? { latitude: routeOrigin.latitude, longitude: routeOrigin.longitude } : null,
            color: MapTrace.originPin,
            title: t('map.markerOrigin'),
          },
          {
            key: 'destination',
            point: routeDestination ? { latitude: routeDestination.latitude, longitude: routeDestination.longitude } : null,
            // Naranja intenso cuando este punto es la parada de BAJADA de un viaje activo
            // (routeDestinationLabel presente), distinto del azul del bus y el gris de la
            // caminata, para distinguir de un vistazo dónde debe bajarse el pasajero.
            color: routeDestinationLabel ? '#EA580C' : '#EF4444',
            title: routeDestinationLabel || t('map.markerDestination'),
          },
          {
            key: 'manualOrigin',
            point: manualOrigin ?? null,
            color: '#F59E0B',
            title: t('map.markerManualOrigin'),
          },
        ];

        markerConfigs.forEach(({ key, point, color }) => {
          let current = markersRef.current[key];
          // Un punto fuera del planeta se trata igual que la ausencia de punto: no se pinta.
          if (!point || !isRenderableCoordinate(point)) {
            if (current) {
              current.remove();
              markersRef.current[key] = null;
            }
            delete markerColorsRef.current[key];
            return;
          }

          if (current && markerColorsRef.current[key] !== color) {
            current.remove();
            markersRef.current[key] = null;
            current = null;
          }

          const lngLat: [number, number] = [point.longitude, point.latitude];
          if (!current) {
            const marker = new maplibregl.Marker({ color }).setLngLat(lngLat).addTo(map);
            markersRef.current[key] = marker;
            markerColorsRef.current[key] = color;
          } else {
            current.setLngLat(lngLat);
          }
        });
      }
    }, [t, location, selectedPlace, routeOrigin, routeDestination, routeDestinationLabel, manualOrigin]);

    /**
     * Números de orden y extremos de cada tramo del viaje. Dependen del trazado COMPLETO, no del
     * recorte que va revelando la animación: se recrean una vez por viaje, no una vez por frame.
     */
    const applySegmentAnnotationMarkers = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;

      {
        // Números de orden en el centro de cada tramo: se recrean los marcadores en cada cambio.
        legMarkersRef.current.forEach((marker) => marker.remove());
        legMarkersRef.current = [];
        segmentAnnotations.forEach((annotation) => {
          const element = document.createElement('div');
          element.textContent = String(annotation.order);
          Object.assign(element.style, {
            width: '24px',
            height: '24px',
            borderRadius: '12px',
            // El número lleva el color del tramo: es el vínculo visual con la fila del itinerario.
            background: annotation.color,
            color: '#FFFFFF',
            fontSize: '13px',
            fontWeight: '700',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '2px solid #FFFFFF',
            boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
            cursor: 'pointer',
          } as Partial<CSSStyleDeclaration>);
          element.addEventListener('click', (event) => {
            event.stopPropagation();
            callbacksRef.current.onSegmentPress?.(annotation.id, annotation.midpoint);
          });

          const marker = new maplibregl.Marker({ element })
            .setLngLat([annotation.midpoint.longitude, annotation.midpoint.latitude])
            .addTo(map);
          legMarkersRef.current.push(marker);
        });

        // Indicadores de inicio/fin de cada tramo del viaje activo: mismo estilo que el marcador
        // de parada (círculo con borde de color + punto interior), pero con el color propio de
        // ESE tramo para distinguir de un vistazo dónde empieza y termina cada parte del viaje.
        tripSegmentMarkersRef.current.forEach((marker) => marker.remove());
        tripSegmentMarkersRef.current = [];
        segmentAnnotations.forEach((segment) => {
          [segment.start, segment.end].forEach((coordinate) => {
            const element = document.createElement('div');
            Object.assign(element.style, {
              width: '14px',
              height: '14px',
              borderRadius: '50%',
              background: '#FFFFFF',
              border: `3px solid ${segment.color}`,
              boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
            } as Partial<CSSStyleDeclaration>);

            // Punto interior con el color del tramo
            const dot = document.createElement('div');
            Object.assign(dot.style, {
              width: '6px',
              height: '6px',
              borderRadius: '50%',
              background: segment.color,
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
            } as Partial<CSSStyleDeclaration>);
            element.appendChild(dot);

            const marker = new maplibregl.Marker({ element })
              .setLngLat([coordinate.longitude, coordinate.latitude])
              .addTo(map);
            tripSegmentMarkersRef.current.push(marker);
          });
        });
      }
    }, [segmentAnnotations]);

    /**
     * Paradas públicas: un punto por parada con su nombre en popup (dónde subir/bajar). Se recrean
     * solo cuando cambia la lista, la parada enfocada o la de bajada — nunca al dibujar el trazado.
     */
    const applyStopMarkers = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;

      stopMarkersRef.current.forEach((marker) => marker.remove());
      stopMarkersRef.current = [];
      (stops ?? []).filter((stop) => isRenderableCoordinate(stop)).forEach((stop) => {
        const isSelected = focusedStop?.id === stop.id;
        // La parada de BAJADA usa el mismo tamaño que el resto (visible a cualquier zoom, igual
        // que las demás), solo con color propio (naranja) para distinguirla.
        const isAlightStop = alightStopId === stop.id;
        const element = document.createElement('div');
        Object.assign(element.style, {
          width: isSelected ? '20px' : '14px',
          height: isSelected ? '20px' : '14px',
          borderRadius: '50%',
          background: isAlightStop ? '#FFF7ED' : isSelected ? '#FEF2F2' : '#FFFFFF',
          border: isAlightStop ? '3px solid #EA580C' : isSelected ? '3px solid #EF4444' : '3px solid #0EA5E9',
          boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
          cursor: 'pointer',
        } as Partial<CSSStyleDeclaration>);
        if (isAlightStop || isSelected) {
          element.dataset.keep = 'true';
        } else if (map.getZoom() < STOPS_MIN_ZOOM) {
          element.style.display = 'none';
        }

        const popup = new maplibregl.Popup({ offset: 12, closeButton: false }).setText(
          isAlightStop ? t('map.markerAlightStop') : stop.name
        );
        const marker = new maplibregl.Marker({ element })
          .setLngLat([stop.longitude, stop.latitude])
          .setPopup(popup)
          .addTo(map);
        // Tocar la parada solo abre su nombre: la cámara NO se mueve (igual que en nativo). Acercar
        // a nivel calle aquí rompía el encuadre del itinerario. Cuando la parada se elige desde una
        // LISTA sí hay que ir a buscarla, y de eso se encarga el efecto de `focusedStop`.
        element.addEventListener('click', () => {
          onStopPress?.(stop.id);
        });
        stopMarkersRef.current.push(marker);
      });
    }, [t, stops, focusedStop?.id, alightStopId, onStopPress]);

    // Incidentes activos: círculo ámbar con "!" y el detalle en un popup al tocarlo.
    const applyIncidentMarkers = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;

      incidentMarkersRef.current.forEach((marker) => marker.remove());
      incidentMarkersRef.current = (incidents ?? []).map((incident) => {
        const element = document.createElement('div');
        element.textContent = '!';
        element.title = incident.title;
        Object.assign(element.style, {
          width: '24px',
          height: '24px',
          borderRadius: '12px',
          background: '#EAB308',
          color: '#1F2937',
          fontWeight: '800',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '2px solid #FFFFFF',
          boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
          cursor: 'pointer',
        } as Partial<CSSStyleDeclaration>);
        const popup = new maplibregl.Popup({ offset: 14, closeButton: false }).setText(
          [incident.title, incident.description].filter(Boolean).join(' · ')
        );
        return new maplibregl.Marker({ element })
          .setLngLat([incident.longitude, incident.latitude])
          .setPopup(popup)
          .addTo(map);
      });
    }, [incidents]);

    /**
     * Burbuja de tiempo/distancia del tramo tocado, anclada al punto exacto del toque. Es un
     * marcador propio y no un `Popup` de MapLibre: el popup trae su propia caja, su flecha y su
     * cierre, y aquí se quiere justo lo contrario — una etiqueta pequeña, como la de Google Maps.
     */
    const applySegmentCalloutMarker = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;

      segmentCalloutMarkerRef.current?.remove();
      segmentCalloutMarkerRef.current = null;

      if (!segmentCallout || !isRenderableCoordinate(segmentCallout.coordinate)) {
        return;
      }

      const element = document.createElement('div');
      Object.assign(element.style, {
        display: 'flex',
        alignItems: 'stretch',
        gap: '6px',
        padding: `${SEGMENT_CALLOUT.paddingVertical}px ${SEGMENT_CALLOUT.paddingHorizontal}px`,
        borderRadius: `${SEGMENT_CALLOUT.borderRadius}px`,
        background: SEGMENT_CALLOUT.background,
        color: SEGMENT_CALLOUT.textColor,
        fontSize: `${SEGMENT_CALLOUT.fontSize}px`,
        fontWeight: '600',
        whiteSpace: 'nowrap',
        boxShadow: '0 1px 4px rgba(0,0,0,0.22)',
        // El clic atraviesa la burbuja hasta el mapa: así tocar otro punto del mismo tramo la
        // reubica en vez de quedar bloqueado por la propia etiqueta.
        pointerEvents: 'none',
      } as Partial<CSSStyleDeclaration>);

      const accent = document.createElement('div');
      Object.assign(accent.style, {
        width: `${SEGMENT_CALLOUT.accentWidth}px`,
        borderRadius: `${SEGMENT_CALLOUT.accentWidth}px`,
        background: segmentCallout.color,
        flex: '0 0 auto',
      } as Partial<CSSStyleDeclaration>);
      element.appendChild(accent);

      const label = document.createElement('span');
      label.textContent = segmentCallout.text;
      element.appendChild(label);

      segmentCalloutMarkerRef.current = new maplibregl.Marker({ element, anchor: 'bottom', offset: [0, -6] })
        .setLngLat([segmentCallout.coordinate.longitude, segmentCallout.coordinate.latitude])
        .addTo(map);
    }, [segmentCallout]);

    /**
     * Encuadre del viaje. Solo se mueve la cámara cuando cambia de verdad el conjunto a encuadrar
     * (`centerKey`), nunca por el avance del dibujado ni por el movimiento de los buses.
     */
    const applyBounds = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;

      {
        // `boundsCoordinates` (trazado COMPLETO del viaje, sin recortar por la animación) tiene
        // prioridad cuando se provee, así el zoom no vibra mientras el trazo se dibuja tramo por
        // tramo; si no se provee, se arman los puntos a partir de las coordenadas de render.
        const routePoints = routeCoordinates.length >= 2 ? routeCoordinates : [];
        // El respaldo a partir de los tramos se calcula SOLO si hace falta: copiar el trazado
        // completo en cada llamada, para luego descartarlo porque ya venían límites dados, era
        // trabajo puro de más justo mientras el mapa se mueve.
        let boundsRoutePoints: Array<{ latitude: number; longitude: number }>;
        if (boundsCoordinates && boundsCoordinates.length >= 2) {
          boundsRoutePoints = boundsCoordinates;
        } else {
          const segmentPoints = (segments ?? []).flatMap(
            (segment) => segment.fullCoordinates ?? segment.coordinates
          );
          boundsRoutePoints = segmentPoints.length >= 2 ? segmentPoints : routePoints;
        }
        // Se limpia justo antes de calcular los límites: un solo punto imposible arrastraría el
        // encuadre medio planeta y dejaría el viaje como un pixel.
        // Se limpia justo antes de calcular los límites: un solo punto imposible arrastraría el
        // encuadre medio planeta y dejaría el viaje reducido a un pixel.
        const cleanRoutePoints = sanitizeCoordinates(boundsRoutePoints);
        const focusPoints = [...cleanRoutePoints];
        focusPoints.push(
          // El indicador "bájate aquí" (parada real) SIEMPRE debe quedar dentro del encuadre: sin
          // esto, cuando la parada real cae unos metros fuera del trazo dibujado, el mapa se ajusta
          // tan de cerca que el marcador queda fuera de vista.
          ...(routeDestination && isRenderableCoordinate(routeDestination)
            ? [{ latitude: routeDestination.latitude, longitude: routeDestination.longitude }]
            : []),
          ...(selectedPlace && isRenderableCoordinate(selectedPlace)
            ? [{ latitude: selectedPlace.latitude, longitude: selectedPlace.longitude }]
            : [])
        );

        const centerKey = focusPoints.length
          ? `${boundsRoutePoints.length}:${focusPoints[0].latitude.toFixed(5)},${focusPoints[0].longitude.toFixed(5)}|${focusPoints[focusPoints.length - 1].latitude.toFixed(5)},${focusPoints[focusPoints.length - 1].longitude.toFixed(5)}`
          : '';

        // Con enfoque fijo (detalle de ruta) NO auto-encuadramos la ruta: el mapa se queda
        // centrado en la primera parada al zoom pedido.
        if (!initialFocus && centerKey && centerKey !== lastCenterRef.current) {
          lastCenterRef.current = centerKey;

          if (cleanRoutePoints.length >= 2) {
            const bounds = new maplibregl.LngLatBounds();
            focusPoints.forEach((point) => bounds.extend([point.longitude, point.latitude]));
            // Nunca más margen que mapa: MapLibre ignora el encuadre si no cabe.
            const bottom = 80 + Math.max(0, Math.min(bottomInset, map.getContainer().clientHeight - 260));
            map.fitBounds(bounds, {
              padding: { top: 80, left: 60, right: 60, bottom },
              maxZoom: 15,
              duration: 700,
            });
          } else if (selectedPlace && isRenderableCoordinate(selectedPlace)) {
            map.flyTo({
              center: [selectedPlace.longitude, selectedPlace.latitude],
              zoom: 14,
              duration: 700,
            });
          }
        }
      }
    }, [segments, boundsCoordinates, routeCoordinates, routeDestination, selectedPlace, initialFocus, bottomInset]);

    // Cada paso se reaplica por su cuenta, con sus propias dependencias.
    useEffect(applyGeometry, [applyGeometry]);
    useEffect(applySimpleMarkers, [applySimpleMarkers]);
    useEffect(applySegmentAnnotationMarkers, [applySegmentAnnotationMarkers]);
    useEffect(applyStopMarkers, [applyStopMarkers]);
    useEffect(applyIncidentMarkers, [applyIncidentMarkers]);
    useEffect(applySegmentCalloutMarker, [applySegmentCalloutMarker]);

    // El encuadre se agrupa: los tramos del viaje resuelven su geometría uno a uno (una petición a
    // OSRM cada uno), así que los límites cambian varias veces en el primer segundo. Con un respiro
    // corto se hace UN solo `fitBounds`, ya con todos los tramos resueltos, en vez de encadenar
    // varias animaciones de cámara peleando entre sí.
    useEffect(() => {
      const timer = setTimeout(applyBounds, BOUNDS_SETTLE_MS);
      return () => clearTimeout(timer);
    }, [applyBounds]);

    // Centra el mapa en la parada seleccionada (p. ej. al tocarla en la lista de paradas).
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !focusedStop || !isRenderableCoordinate(focusedStop)) return;
      map.flyTo({ center: [focusedStop.longitude, focusedStop.latitude], zoom: STOP_FOCUS_ZOOM, essential: true });
    }, [focusedStop]);

    // Cambia el estilo del mapa (claro/oscuro) al cambiar el tema. setStyle descarta las fuentes y
    // capas propias del estilo anterior (los marcadores son DOM y sobreviven), así que solo hay que
    // rehacer la geometría cuando el nuevo estilo termina de cargar.
    const applyGeometryRef = useRef(applyGeometry);
    applyGeometryRef.current = applyGeometry;

    useEffect(() => {
      const map = mapRef.current;
      if (!map || appliedStyleRef.current === styleUrl) return;

      appliedStyleRef.current = styleUrl;
      map.setStyle(styleUrl);
      map.once('styledata', () => applyGeometryRef.current());
    }, [styleUrl]);

    useEffect(() => {
      if (!mapRef.current) {
        return;
      }

      mapRef.current.resize();
    }, [width, height]);

    return (
      <View style={styles.container}>
        <div ref={containerRef} style={{ ...styles.webMap, minHeight: webMinHeight }} />
        {mapReady ? null : <MapSkeleton />}
      </View>
    );
  }
);

OpenFreeMapView.displayName = 'OpenFreeMapView';

const styles = {
  container: {
    flex: 1,
  },
  webMap: {
    width: '100%',
    height: '100%',
    minHeight: 300,
  } as React.CSSProperties,
};

/**
 * Memorizado: durante el dibujado progresivo del viaje el padre se repinta varias veces por
 * segundo. Sin esto, el mapa entero se reconciliaba en cada uno de esos repintados.
 */
const MemoizedOpenFreeMapView = React.memo(OpenFreeMapView);
MemoizedOpenFreeMapView.displayName = 'OpenFreeMapView';

export default MemoizedOpenFreeMapView;
