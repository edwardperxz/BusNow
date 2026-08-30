/**
 * Banco de pruebas de RENDIMIENTO del trazado de la ruta al destino (solo web, solo desarrollo).
 *
 * Monta el mapa REAL (`OpenFreeMapView` web, MapLibre) con un viaje de tres tramos y ~13.800 puntos
 * —un viaje largo, por encima de lo habitual— y mide en el navegador lo que de verdad producía el
 * tirón: cuántas veces se recrean los marcadores del DOM, cuántas veces se reenvía el trazado al
 * motor de mapas y cuántos fotogramas largos bloquean el hilo mientras la línea se dibuja.
 *
 * Se ejecuta en dos modos sobre la MISMA máquina y el MISMO viaje:
 * - `?mode=fixed`  → la tubería real de la app (hook memorizado + reutilización de tramos).
 * - `?mode=naive`  → reproduce el comportamiento anterior (publicar en cada fotograma con copias
 *                    nuevas de los arrays y sin reutilizar objetos de tramo), como referencia.
 *
 * El informe se envía por POST a `/result`, que recoge `scripts/perf-proof.mjs`.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import maplibregl from 'maplibre-gl';

import { SettingsProvider } from '../src/context/SettingsContext';
import OpenFreeMapView from '../src/features/map/components/OpenFreeMapView';
import type { MapStopMarker, TripMapSegment } from '../src/features/map/components/OpenFreeMapView.types';
import { useAnimatedRouteDrawing } from '../src/features/map/hooks/useAnimatedRouteDrawing';
import type { AnimatedRouteSegmentInput } from '../src/features/map/hooks/useAnimatedRouteDrawing';
import { buildMapSegments, EMPTY_SEGMENTS } from '../src/features/map/utils/buildMapSegments';
import type { TripGeometry } from '../src/features/map/trip/useTripPlanGeometry';
import type { TripLeg, TripPlan } from '../src/features/map/trip/types';
import type { MapCoordinate } from '../src/features/map/types';

type Mode = 'fixed' | 'naive';

const CENTER: MapCoordinate = { latitude: 8.4333, longitude: -82.4333 };

function readMode(): Mode {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'fixed';
  return new URLSearchParams(window.location.search).get('mode') === 'naive' ? 'naive' : 'fixed';
}

/** Polilínea determinista: recta con ondulación, del tamaño que devuelve OSRM en un tramo real. */
function makeLine(from: MapCoordinate, to: MapCoordinate, points: number): MapCoordinate[] {
  const out: MapCoordinate[] = [];
  for (let i = 0; i < points; i += 1) {
    const t = i / (points - 1);
    out.push({
      latitude: from.latitude + (to.latitude - from.latitude) * t + Math.sin(t * 40) * 0.0016,
      longitude: from.longitude + (to.longitude - from.longitude) * t + Math.cos(t * 33) * 0.0016,
    });
  }
  return out;
}

const A: MapCoordinate = { latitude: 8.4100, longitude: -82.4500 };
const B: MapCoordinate = { latitude: 8.4180, longitude: -82.4430 };
const C: MapCoordinate = { latitude: 8.4620, longitude: -82.3900 };
const D: MapCoordinate = { latitude: 8.4680, longitude: -82.3840 };

const GEOMETRY_POINTS: Record<string, MapCoordinate[]> = {
  // Tamaño de estrés (un viaje largo con trasbordo ronda los 3.000-4.000 puntos): con el trazado
  // grande la diferencia entre reenviar un tramo o todos deja de esconderse tras el margen del
  // navegador de escritorio y se parece a lo que sufre un teléfono de gama media.
  '0:originWalk': makeLine(A, B, 900),
  '1:bus': makeLine(B, C, 12000),
  '2:finalWalk': makeLine(C, D, 900),
};

const endpoint = (coordinate: MapCoordinate, label: string) => ({
  coordinate,
  kind: 'stop' as const,
  label,
});

const LEGS = [
  {
    id: '0:originWalk',
    index: 0,
    order: 1,
    kind: 'walk',
    role: 'originWalk',
    from: endpoint(A, 'Tu ubicación'),
    to: endpoint(B, 'Parada Central'),
    distanceMeters: 450,
    durationSeconds: 360,
  },
  {
    id: '1:bus',
    index: 1,
    order: 2,
    kind: 'bus',
    role: 'bus',
    from: endpoint(B, 'Parada Central'),
    to: endpoint(C, 'Av. Obaldía'),
    distanceMeters: 9200,
    durationSeconds: 720,
    route: { id: 'r5', name: 'Ruta 5 – David' },
    routeStops: [],
    boardStop: { id: 's1', name: 'Parada Central' },
    alightStop: { id: 's2', name: 'Av. Obaldía' },
    stopCount: 8,
    busIndex: 0,
    isLastBusLeg: true,
  },
  {
    id: '2:finalWalk',
    index: 2,
    order: 3,
    kind: 'walk',
    role: 'finalWalk',
    from: endpoint(C, 'Av. Obaldía'),
    to: endpoint(D, 'Tu destino'),
    distanceMeters: 210,
    durationSeconds: 180,
  },
] as unknown as TripLeg[];

const PLAN = {
  id: 'perf-trip',
  legs: LEGS,
  totalWalkMeters: 660,
  totalWalkSeconds: 540,
  totalDurationSeconds: 1260,
  busLegCount: 1,
  transferCount: 0,
  origin: endpoint(A, 'Tu ubicación'),
  destination: endpoint(D, 'Tu destino'),
} as unknown as TripPlan;

const GEOMETRY: TripGeometry = Object.fromEntries(
  Object.entries(GEOMETRY_POINTS).map(([id, coordinates]) => [id, { coordinates } as TripGeometry[string]])
);

const ANIMATED_INPUTS: AnimatedRouteSegmentInput[] = LEGS.map((leg) => ({
  id: leg.id,
  coordinates: GEOMETRY_POINTS[leg.id],
}));

/** Paradas públicas de la ruta: son marcadores DOM y eran lo más caro de recrear. */
const STOPS: MapStopMarker[] = Array.from({ length: 120 }, (_, index) => {
  const point = GEOMETRY_POINTS['1:bus'][Math.floor((index / 120) * 11999)];
  return { id: `stop-${index}`, name: `Parada ${index + 1}`, ...point, order: index };
});

const BOUNDS = [...GEOMETRY_POINTS['0:originWalk'], ...GEOMETRY_POINTS['1:bus'], ...GEOMETRY_POINTS['2:finalWalk']];

// ---------------------------------------------------------------------------------------------
// Instrumentación
// ---------------------------------------------------------------------------------------------

interface Counters {
  markerCreations: number;
  setDataCalls: number;
  publications: number;
  /** Suma de tramos cuyo array de coordenadas cambió de identidad en cada publicación. */
  segmentArrayChanges: number;
  /** Suma de objetos de tramo nuevos entregados al mapa en cada publicación. */
  segmentObjectChanges: number;
  frames: number[];
  longTasksMs: number;
  /** Diagnóstico: sin estilo cargado el mapa no procesa el trazado y la medición no vale. */
  mapsCreated: number;
  styleLoads: number;
  errors: string[];
}

/** Avisos de «el estilo del mapa ya cargó»: el banco no mide hasta entonces. */
const MAP_LOADED_LISTENERS = new Set<() => void>();

function installProbes(counters: Counters) {
  const OriginalMarker = maplibregl.Marker as unknown as new (...args: unknown[]) => unknown;
  if (!(maplibregl as { __perfPatched?: boolean }).__perfPatched) {
    (maplibregl as { __perfPatched?: boolean }).__perfPatched = true;
    function PatchedMarker(this: unknown, ...args: unknown[]) {
      counters.markerCreations += 1;
      return new OriginalMarker(...args);
    }
    PatchedMarker.prototype = OriginalMarker.prototype;
    (maplibregl as unknown as Record<string, unknown>).Marker = PatchedMarker;

    const OriginalMap = maplibregl.Map as unknown as new (...args: unknown[]) => maplibregl.Map;
    function PatchedMap(this: unknown, ...args: unknown[]) {
      counters.mapsCreated += 1;
      const instance = new OriginalMap(...args);
      instance.on('load', () => {
        counters.styleLoads += 1;
        MAP_LOADED_LISTENERS.forEach((listener) => listener());
      });
      instance.on('error', (event: { error?: { message?: string } }) => {
        const message = event?.error?.message ?? 'error de mapa';
        if (counters.errors.length < 8 && !counters.errors.includes(message)) {
          counters.errors.push(message);
        }
      });
      return instance;
    }
    PatchedMap.prototype = OriginalMap.prototype;
    (maplibregl as unknown as Record<string, unknown>).Map = PatchedMap;

    const source = (maplibregl as unknown as { GeoJSONSource?: { prototype: { setData: (d: unknown) => unknown } } })
      .GeoJSONSource;
    if (source?.prototype?.setData) {
      const originalSetData = source.prototype.setData;
      source.prototype.setData = function patchedSetData(data: unknown) {
        counters.setDataCalls += 1;
        return originalSetData.call(this, data);
      };
    }
  }

  // Diagnóstico del entorno: sin WebGL, MapLibre no llega a cargar el estilo y la medición del
  // motor de mapas no vale (el resto de métricas de React sigue siendo válido).
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    counters.errors.push(gl ? 'webgl: ok' : 'webgl: NO DISPONIBLE');
  } catch (error) {
    counters.errors.push(`webgl: ${String(error)}`);
  }

  const originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const message = args.map((value) => String(value)).join(' ').slice(0, 200);
    if (counters.errors.length < 10 && !counters.errors.includes(message)) {
      counters.errors.push(message);
    }
    originalConsoleError(...args);
  };
  window.addEventListener('error', (event) => {
    const message = `window: ${event.message}`.slice(0, 200);
    if (counters.errors.length < 10 && !counters.errors.includes(message)) {
      counters.errors.push(message);
    }
  });

  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const observer = new PerformanceObserver((list) => {
        list.getEntries().forEach((entry) => {
          counters.longTasksMs += entry.duration;
        });
      });
      observer.observe({ entryTypes: ['longtask'] });
    } catch {
      // El navegador no soporta longtask: el resto de métricas sigue siendo válido.
    }
  }
}

/**
 * Los sondeos se instalan al CARGAR el módulo, no en un efecto: los efectos de los hijos corren
 * antes que los del padre, así que el mapa y sus primeros marcadores ya estarían creados —y sin
 * contar— cuando el efecto del banco llegara a parchear MapLibre.
 */
const COUNTERS: Counters = {
  markerCreations: 0,
  setDataCalls: 0,
  publications: 0,
  segmentArrayChanges: 0,
  segmentObjectChanges: 0,
  frames: [],
  longTasksMs: 0,
  mapsCreated: 0,
  styleLoads: 0,
  errors: [],
};
installProbes(COUNTERS);

/**
 * Reproduce el dibujado ANTERIOR al arreglo: publica en cada fotograma (~60 fps) y devuelve copias
 * nuevas de los arrays, de modo que ningún tramo conserva su identidad entre pasos.
 */
function useNaiveRouteDrawing(segments: AnimatedRouteSegmentInput[]) {
  const [visibleById, setVisibleById] = useState<Record<string, MapCoordinate[]>>({});
  const [isAnimating, setIsAnimating] = useState(true);

  useEffect(() => {
    if (segments.length === 0) {
      return undefined;
    }
    let cursor = 0;
    let startedAt = 0;
    let frame = 0;
    const perSegmentMs = 700;

    const step = (now: number) => {
      if (cursor >= segments.length) {
        setIsAnimating(false);
        return;
      }
      if (startedAt === 0) startedAt = now;
      const segment = segments[cursor];
      const progress = Math.min(1, (now - startedAt) / perSegmentMs);
      const count = Math.max(2, Math.round(progress * segment.coordinates.length));
      setVisibleById((current) => {
        const next: Record<string, MapCoordinate[]> = {};
        segments.forEach((item, index) => {
          if (index < cursor) next[item.id] = item.coordinates.slice();
          else if (index === cursor) next[item.id] = item.coordinates.slice(0, count);
          else next[item.id] = [];
        });
        return next;
      });
      if (progress >= 1) {
        cursor += 1;
        startedAt = 0;
      }
      frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [segments]);

  return { visibleById, isAnimating };
}

// ---------------------------------------------------------------------------------------------

function PerfScene({ mode, armed, counters }: { mode: Mode; armed: boolean; counters: Counters }) {
  const inputs = armed ? ANIMATED_INPUTS : EMPTY_INPUTS;
  const fixed = useAnimatedRouteDrawing(armed ? PLAN.id : null, inputs);
  const naive = useNaiveRouteDrawing(mode === 'naive' ? inputs : EMPTY_INPUTS);
  const visibleById = mode === 'naive' ? naive.visibleById : fixed.visibleById;
  const isAnimating = mode === 'naive' ? naive.isAnimating : fixed.isAnimating;

  const previousRef = useRef<TripMapSegment[]>(EMPTY_SEGMENTS);
  const lastByIdRef = useRef<Map<string, TripMapSegment>>(new Map());

  const segments = useMemo(() => {
    const next = buildMapSegments({
      plan: armed ? PLAN : null,
      geometry: GEOMETRY,
      visibleById,
      isAnimating,
      walkColor: '#6B7280',
      // En modo `naive` no se reutilizan los objetos del paso anterior, igual que antes del arreglo.
      previous: mode === 'naive' ? EMPTY_SEGMENTS : previousRef.current,
    });
    previousRef.current = next;

    counters.publications += 1;
    next.forEach((segment) => {
      const before = lastByIdRef.current.get(segment.id);
      if (!before) return;
      if (before.coordinates !== segment.coordinates) counters.segmentArrayChanges += 1;
      if (before !== segment) counters.segmentObjectChanges += 1;
    });
    lastByIdRef.current = new Map(next.map((segment) => [segment.id, segment]));
    return next;
  }, [visibleById, isAnimating, mode, armed, counters]);

  const noop = useCallback(() => undefined, []);

  return (
    <OpenFreeMapView
      initialCenter={CENTER}
      location={null}
      segments={segments}
      selectedSegmentId={null}
      onSegmentPress={noop}
      boundsCoordinates={BOUNDS}
      stops={STOPS}
      alightStopId="stop-39"
      selectedPlace={null}
      routeOrigin={null}
      routeDestination={{ latitude: D.latitude, longitude: D.longitude, address: 'Tu destino' }}
      routeDestinationLabel="Bájate aquí"
      manualOrigin={null}
      onRegionChange={noop}
      onMapClick={noop}
      onInteractionStart={noop}
      onInteractionEnd={noop}
      enablePolylineHitArea={false}
    />
  );
}

const EMPTY_INPUTS: AnimatedRouteSegmentInput[] = [];

/** Duración de la ventana de medición: cubre el dibujado completo y el asentamiento posterior. */
const MEASURE_MS = 4000;
/** Respiro tras cargar el estilo para que el mapa acabe su primer render antes de medir. */
const WARMUP_SETTLE_MS = 1500;

export default function PerfProofApp() {
  const mode = readMode();
  const countersRef = useRef<Counters>(COUNTERS);
  const [status, setStatus] = useState('esperando al mapa…');
  // El viaje no se traza hasta que el mapa terminó de cargar su estilo: si no, la medición
  // recogería el arranque de MapLibre (descarga del estilo, primer render) en vez del dibujado.
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    const counters = countersRef.current;
    let warmupTimer = 0;
    const onMapLoaded = () => {
      warmupTimer = window.setTimeout(() => {
        // Se descarta todo lo del arranque: la medición empieza en cero justo antes del trazado.
        counters.markerCreations = 0;
        counters.setDataCalls = 0;
        counters.publications = 0;
        counters.segmentArrayChanges = 0;
        counters.segmentObjectChanges = 0;
        counters.longTasksMs = 0;
        counters.frames.length = 0;
        setStatus('midiendo…');
        setArmed(true);
      }, WARMUP_SETTLE_MS);
    };
    MAP_LOADED_LISTENERS.add(onMapLoaded);
    return () => {
      MAP_LOADED_LISTENERS.delete(onMapLoaded);
      clearTimeout(warmupTimer);
    };
  }, []);

  useEffect(() => {
    if (!armed) {
      return undefined;
    }
    const counters = countersRef.current;

    const measureStart = performance.now();
    let last = measureStart;
    let raf = 0;
    // Momento (ms desde que arranca el trazado) de cada fotograma largo: no es lo mismo un tirón a
    // mitad del dibujado que el coste único de dar de alta las capas del mapa al principio.
    const slowFrameOffsets: number[] = [];
    const tick = (now: number) => {
      const delta = now - last;
      counters.frames.push(delta);
      if (delta > 50) {
        slowFrameOffsets.push(Number((now - measureStart).toFixed(0)));
      }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const timer = setTimeout(() => {
      cancelAnimationFrame(raf);
      const frames = counters.frames.slice().sort((a, b) => a - b);
      const at = (q: number) => (frames.length ? frames[Math.min(frames.length - 1, Math.floor(frames.length * q))] : 0);
      const report = {
        mode,
        markerCreations: counters.markerCreations,
        setDataCalls: counters.setDataCalls,
        publications: counters.publications,
        segmentArrayChanges: counters.segmentArrayChanges,
        segmentObjectChanges: counters.segmentObjectChanges,
        frameCount: frames.length,
        frameP50: Number(at(0.5).toFixed(1)),
        frameP95: Number(at(0.95).toFixed(1)),
        frameMax: Number((frames[frames.length - 1] ?? 0).toFixed(1)),
        framesOver50ms: frames.filter((value) => value > 50).length,
        framesOver100ms: frames.filter((value) => value > 100).length,
        slowFrameOffsets,
        longTasksMs: Number(counters.longTasksMs.toFixed(1)),
        mapsCreated: counters.mapsCreated,
        styleLoads: counters.styleLoads,
        errors: counters.errors,
      };
      setStatus(JSON.stringify(report));
      document.title = `perf:${JSON.stringify(report)}`;
      void fetch('/result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(report),
      }).catch(() => undefined);
    }, MEASURE_MS);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [mode, armed]);

  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <View style={styles.root}>
          <View style={styles.map}>
            <PerfScene mode={mode} armed={armed} counters={countersRef.current} />
          </View>
          <Text style={styles.status}>{`${mode} — ${status}`}</Text>
        </View>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  map: { width: 480, height: 720 },
  status: { fontSize: 11, padding: 8 },
});
