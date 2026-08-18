import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import maplibregl from 'maplibre-gl';

import { useSettings } from '../../../context/SettingsContext';
import { OpenFreeMapHandle, OpenFreeMapViewProps } from './OpenFreeMapView.types';
import {
  ROUTE_POLYLINE_VISIBLE_WIDTH,
  ROUTE_POLYLINE_HIT_AREA_WIDTH,
  MAP_MIN_ZOOM,
  MAP_MAX_ZOOM,
  CHIRIQUI_BOUNDS,
  OPENFREEMAP_STYLE_URL_LIGHT,
  OPENFREEMAP_STYLE_URL_DARK,
  TRIP_SEGMENT_COLORS,
} from '../constants';

// Nivel de zoom calle usado al centrar una parada seleccionada, más cercano que el encuadre normal.
const STOP_FOCUS_ZOOM = 17;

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

function toFeatureCollection(points: Array<{ latitude: number; longitude: number }>) {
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

function toMultiLineFeatureCollection(lines: Array<Array<{ latitude: number; longitude: number }>>) {
  return {
    type: 'FeatureCollection' as const,
    features: lines
      .filter((points) => points.length >= 2)
      .map((points) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'LineString' as const,
          coordinates: points.map((point) => [point.longitude, point.latitude]),
        },
        properties: {},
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
    const { width, height } = useWindowDimensions();
    const isLandscape = width > height;
    const webMinHeight = isLandscape ? 260 : 320;
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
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
    // Indicadores de inicio/fin de cada tramo del viaje activo; se recrean al cambiar `tripSegmentMarkers`.
    const tripSegmentMarkersRef = useRef<maplibregl.Marker[]>([]);
    // Evita recentrar el mapa en cada actualización de buses; solo al cambiar destino/ruta.
    const lastCenterRef = useRef<string>('');
    // El mapa se centra en la ubicación del usuario UNA sola vez, cuando el GPS resuelve al arrancar.
    const hasCenteredOnUserRef = useRef(false);
    // Estilo actualmente aplicado al mapa: al cambiar el tema se llama a setStyle una sola vez.
    const appliedStyleRef = useRef(styleUrl);
    // Los listeners del área de toque de la ruta se registran una sola vez: en MapLibre las
    // suscripciones por capa persisten aunque la capa se recree tras un setStyle (cambio de tema).
    const hitAreaBoundRef = useRef(false);

    // Callbacks del padre guardados en un ref: el mapa se crea una sola vez (al montar) y los
    // handlers leen siempre la última versión, sin recrear el mapa cuando cambian (evita el
    // teardown/rebuild completo del mapa en cada interacción → arranque y uso más fluidos).
    const callbacksRef = useRef({ onRegionChange, onMapClick, onInteractionStart, onInteractionEnd, onPolylineTap });
    callbacksRef.current = { onRegionChange, onMapClick, onInteractionStart, onInteractionEnd, onPolylineTap };

    useImperativeHandle(ref, () => ({
      centerOnUser: () => {
        if (!mapRef.current || !location) return;
        mapRef.current.easeTo({
          center: [location.longitude, location.latitude],
          zoom: 15,
          duration: 600,
        });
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
      });

      mapRef.current = map;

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
        etaData: toFeatureCollection(etaCoordinates),
        transferRouteData: toFeatureCollection(transferRouteCoordinates ?? []),
        secondTransferRouteData: toFeatureCollection(secondTransferRouteCoordinates ?? []),
        originWalkData: toFeatureCollection(originWalkCoordinates ?? []),
        transferWalkData1: toFeatureCollection((transferWalkCoordinates ?? [])[0] ?? []),
        transferWalkData2: toFeatureCollection((transferWalkCoordinates ?? [])[1] ?? []),
      }),
      [
        routeCoordinates,
        etaCoordinates,
        transferRouteCoordinates,
        secondTransferRouteCoordinates,
        originWalkCoordinates,
        transferWalkCoordinates,
      ]
    );

    // Reaplica fuentes/capas/marcadores. Se llama al cargar el mapa, al cambiar los datos y
    // tras un setStyle (cambio de tema), que borra las capas personalizadas del estilo anterior.
    const applyData = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;

      {
        ensureGeoJsonSource(map, 'route-source', mapData.routeData as unknown as GeoJSON.FeatureCollection);
        ensureGeoJsonSource(map, 'eta-source', mapData.etaData as unknown as GeoJSON.FeatureCollection);
        ensureGeoJsonSource(map, 'transfer-route-source', mapData.transferRouteData as unknown as GeoJSON.FeatureCollection);
        ensureGeoJsonSource(map, 'second-transfer-route-source', mapData.secondTransferRouteData as unknown as GeoJSON.FeatureCollection);
        ensureGeoJsonSource(map, 'origin-walk-source', mapData.originWalkData as unknown as GeoJSON.FeatureCollection);
        ensureGeoJsonSource(map, 'transfer-walk-source-1', mapData.transferWalkData1 as unknown as GeoJSON.FeatureCollection);
        ensureGeoJsonSource(map, 'transfer-walk-source-2', mapData.transferWalkData2 as unknown as GeoJSON.FeatureCollection);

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
              'line-color': 'rgba(15, 23, 42, 0.35)',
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
              'line-color': TRIP_SEGMENT_COLORS.bus1,
              'line-width': ROUTE_POLYLINE_VISIBLE_WIDTH,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('transfer-route-line-casing')) {
          map.addLayer({
            id: 'transfer-route-line-casing',
            type: 'line',
            source: 'transfer-route-source',
            paint: {
              'line-color': 'rgba(15, 23, 42, 0.35)',
              'line-width': ROUTE_POLYLINE_VISIBLE_WIDTH + 5,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('transfer-route-line')) {
          map.addLayer({
            id: 'transfer-route-line',
            type: 'line',
            source: 'transfer-route-source',
            paint: {
              'line-color': TRIP_SEGMENT_COLORS.bus2,
              'line-width': ROUTE_POLYLINE_VISIBLE_WIDTH,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('second-transfer-route-line-casing')) {
          map.addLayer({
            id: 'second-transfer-route-line-casing',
            type: 'line',
            source: 'second-transfer-route-source',
            paint: {
              'line-color': 'rgba(15, 23, 42, 0.35)',
              'line-width': ROUTE_POLYLINE_VISIBLE_WIDTH + 5,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('second-transfer-route-line')) {
          map.addLayer({
            id: 'second-transfer-route-line',
            type: 'line',
            source: 'second-transfer-route-source',
            paint: {
              'line-color': TRIP_SEGMENT_COLORS.bus3,
              'line-width': ROUTE_POLYLINE_VISIBLE_WIDTH,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('transfer-walk-line-1')) {
          map.addLayer({
            id: 'transfer-walk-line-1',
            type: 'line',
            source: 'transfer-walk-source-1',
            paint: {
              'line-color': TRIP_SEGMENT_COLORS.transferWalk1,
              'line-width': 3,
              'line-dasharray': [1, 2],
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('transfer-walk-line-2')) {
          map.addLayer({
            id: 'transfer-walk-line-2',
            type: 'line',
            source: 'transfer-walk-source-2',
            paint: {
              'line-color': TRIP_SEGMENT_COLORS.transferWalk2,
              'line-width': 3,
              'line-dasharray': [1, 2],
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('eta-line')) {
          // Hoy este slot se usa como la caminata final (parada de bajada → destino real). Se
          // pinta en rosa punteado, igual que el resto de tramos a pie finales, para no confundirse
          // con el azul sólido del trazado de bus que termina justo antes de este tramo.
          map.addLayer({
            id: 'eta-line',
            type: 'line',
            source: 'eta-source',
            paint: {
              'line-color': TRIP_SEGMENT_COLORS.finalWalk,
              'line-width': 3,
              'line-dasharray': [1, 2],
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        if (!map.getLayer('origin-walk-line')) {
          map.addLayer({
            id: 'origin-walk-line',
            type: 'line',
            source: 'origin-walk-source',
            paint: {
              'line-color': TRIP_SEGMENT_COLORS.originWalk,
              'line-width': 3,
              'line-dasharray': [1, 2],
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }

        // La ubicación del bus no se dibuja: solo se usa internamente para el ETA.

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
            color: '#22C55E',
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
          if (!point) {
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

        // Números de orden en el centro de cada tramo: se recrean los marcadores en cada cambio.
        legMarkersRef.current.forEach((marker) => marker.remove());
        legMarkersRef.current = [];
        (legLabels ?? []).forEach((label) => {
          const element = document.createElement('div');
          element.textContent = String(label.order);
          Object.assign(element.style, {
            width: '24px',
            height: '24px',
            borderRadius: '12px',
            background: '#475569',
            color: '#FFFFFF',
            fontSize: '13px',
            fontWeight: '700',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '2px solid #FFFFFF',
            boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
          } as Partial<CSSStyleDeclaration>);

          const marker = new maplibregl.Marker({ element })
            .setLngLat([label.longitude, label.latitude])
            .addTo(map);
          legMarkersRef.current.push(marker);
        });

        // Paradas públicas: un punto por parada con su nombre en popup (dónde subir/bajar).
        stopMarkersRef.current.forEach((marker) => marker.remove());
        stopMarkersRef.current = [];
        (stops ?? []).forEach((stop) => {
          const isSelected = focusedStop?.id === stop.id;
          // La parada de BAJADA usa el mismo tamaño que el resto (visible a cualquier zoom, igual
          // que las demás), solo con color propio (naranja) para distinguirla; se recrea cada vez
          // que `alightStopId` cambia (las paradas se recrean por completo en cada `applyData`).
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

          const popup = new maplibregl.Popup({ offset: 12, closeButton: false }).setText(
            isAlightStop ? t('map.markerAlightStop') : stop.name
          );
          const marker = new maplibregl.Marker({ element })
            .setLngLat([stop.longitude, stop.latitude])
            .setPopup(popup)
            .addTo(map);
          // Al tocar la parada, el mapa se centra en ella (con más zoom) y se avisa para sincronizar la lista.
          element.addEventListener('click', () => {
            map.flyTo({ center: [stop.longitude, stop.latitude], zoom: STOP_FOCUS_ZOOM, essential: true });
            onStopPress?.(stop.id);
          });
          stopMarkersRef.current.push(marker);
        });

        // Indicadores de inicio/fin de cada tramo del viaje activo: mismo estilo que el marcador
        // de parada (círculo con borde de color + punto interior), pero con el color propio de
        // ESE tramo para distinguir de un vistazo dónde empieza y termina cada parte del viaje.
        tripSegmentMarkersRef.current.forEach((marker) => marker.remove());
        tripSegmentMarkersRef.current = [];
        (tripSegmentMarkers ?? []).forEach((segment) => {
          [
            { key: `${segment.id}-start`, coordinate: segment.start },
            { key: `${segment.id}-end`, coordinate: segment.end },
          ].forEach(({ key, coordinate }) => {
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

        // Encuadra el viaje completo (caminata + ruta + destino) una sola vez por cambio, no al
        // mover buses ni en cada frame del dibujado progresivo. `boundsCoordinates` (trazado
        // COMPLETO del viaje, sin recortar por la animación) tiene prioridad cuando se provee, así
        // el zoom no vibra mientras el trazo se dibuja tramo por tramo; si no se provee, cae en el
        // comportamiento anterior (armar los puntos a partir de las coordenadas de render).
        const routePoints = routeCoordinates.length >= 2 ? routeCoordinates : [];
        const boundsRoutePoints = boundsCoordinates && boundsCoordinates.length >= 2 ? boundsCoordinates : routePoints;
        const transferRoutePoints = transferRouteCoordinates && transferRouteCoordinates.length >= 2 ? transferRouteCoordinates : [];
        const secondTransferRoutePoints =
          secondTransferRouteCoordinates && secondTransferRouteCoordinates.length >= 2 ? secondTransferRouteCoordinates : [];
        const originWalkPoints = originWalkCoordinates && originWalkCoordinates.length >= 2 ? originWalkCoordinates : [];
        const transferWalkPoints = (transferWalkCoordinates ?? []).flat();
        const focusPoints = boundsCoordinates
          ? [...boundsCoordinates]
          : [
              ...originWalkPoints,
              ...routePoints,
              ...transferRoutePoints,
              ...secondTransferRoutePoints,
              ...transferWalkPoints,
            ];
        focusPoints.push(
          // El indicador "bájate aquí" (parada real) SIEMPRE debe quedar dentro del encuadre: sin
          // esto, cuando la parada real cae unos metros fuera del trazo dibujado, el mapa se ajusta
          // tan de cerca que el marcador queda fuera de vista.
          ...(routeDestination ? [{ latitude: routeDestination.latitude, longitude: routeDestination.longitude }] : []),
          ...(selectedPlace ? [{ latitude: selectedPlace.latitude, longitude: selectedPlace.longitude }] : [])
        );

        const centerKey = focusPoints.length
          ? `${boundsRoutePoints.length}:${focusPoints[0].latitude.toFixed(5)},${focusPoints[0].longitude.toFixed(5)}|${focusPoints[focusPoints.length - 1].latitude.toFixed(5)},${focusPoints[focusPoints.length - 1].longitude.toFixed(5)}`
          : '';

        // Con enfoque fijo (detalle de ruta) NO auto-encuadramos la ruta: el mapa se queda
        // centrado en la primera parada al zoom pedido.
        if (!initialFocus && centerKey && centerKey !== lastCenterRef.current) {
          lastCenterRef.current = centerKey;

          if (boundsRoutePoints.length >= 2) {
            const bounds = new maplibregl.LngLatBounds();
            focusPoints.forEach((point) => bounds.extend([point.longitude, point.latitude]));
            map.fitBounds(bounds, { padding: 80, maxZoom: 15, duration: 700 });
          } else if (selectedPlace) {
            map.flyTo({
              center: [selectedPlace.longitude, selectedPlace.latitude],
              zoom: 14,
              duration: 700,
            });
          }
        }
      }
    }, [
      t,
      location,
      mapData,
      legLabels,
      boundsCoordinates,
      stops,
      focusedStop,
      alightStopId,
      onStopPress,
      originWalkCoordinates,
      routeCoordinates,
      transferRouteCoordinates,
      secondTransferRouteCoordinates,
      transferWalkCoordinates,
      routeDestination,
      routeDestinationLabel,
      routeOrigin,
      selectedPlace,
      manualOrigin,
      enablePolylineHitArea,
      initialFocus,
      tripSegmentMarkers,
    ]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      if (map.isStyleLoaded()) {
        applyData();
      } else {
        map.once('load', applyData);
      }
    }, [applyData]);

    // Centra el mapa en la parada seleccionada (p. ej. al tocarla en la lista de paradas).
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !focusedStop) return;
      map.flyTo({ center: [focusedStop.longitude, focusedStop.latitude], zoom: STOP_FOCUS_ZOOM, essential: true });
    }, [focusedStop]);

    // Cambia el estilo del mapa (claro/oscuro) al cambiar el tema. setStyle descarta las fuentes
    // y capas propias del estilo anterior, así que se reaplican cuando el nuevo estilo termina de cargar.
    useEffect(() => {
      const map = mapRef.current;
      if (!map || appliedStyleRef.current === styleUrl) return;

      appliedStyleRef.current = styleUrl;
      map.setStyle(styleUrl);
      map.once('styledata', () => applyData());
    }, [styleUrl, applyData]);

    useEffect(() => {
      if (!mapRef.current) {
        return;
      }

      mapRef.current.resize();
    }, [width, height]);

    return (
      <View style={styles.container}>
        <div ref={containerRef} style={{ ...styles.webMap, minHeight: webMinHeight }} />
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

export default OpenFreeMapView;
