import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { MapCoordinate } from '../types';

export interface AnimatedRouteSegmentInput {
  id: string;
  coordinates: MapCoordinate[];
}

interface UseAnimatedRouteDrawingResult {
  visibleById: Record<string, MapCoordinate[]>;
  completedById: Record<string, boolean>;
  activeSegmentIndex: number;
  isAnimating: boolean;
}

/**
 * Presupuesto de tiempo de TODO el dibujado, repartido entre los tramos según su longitud. Antes
 * cada tramo costaba 700 ms fijos, así que un viaje con trasbordos tenía al mapa ocupado varios
 * segundos seguidos.
 */
const TOTAL_DRAW_MS = 1100;
/** Un tramo corto tampoco debe aparecer de golpe. */
const MIN_SEGMENT_MS = 220;
/**
 * Cadencia máxima de repintado (~25 fps). Cada paso re-renderiza la pantalla del mapa y reenvía la
 * polilínea al motor de mapas: a 60 fps eso satura el hilo de JS y el mapa se siente trabado. A
 * esta cadencia el trazo sigue viéndose fluido y queda margen para los gestos.
 */
const FRAME_INTERVAL_MS = 40;

/** Progreso suave (mismo perfil que el `Easing.inOut(cubic)` anterior). */
function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** '1' por tramo con geometría utilizable, '0' si aún no ha resuelto. Cambia al hidratarse. */
function buildHydrationKey(segments: AnimatedRouteSegmentInput[]): string {
  return segments.map((segment) => (segment.coordinates.length >= 2 ? '1' : '0')).join('');
}

/**
 * Revela progresivamente las coordenadas de una secuencia de tramos (bus/caminata), en orden.
 *
 * El estado publicado es el NÚMERO de puntos visibles de cada tramo, no una copia del array: los
 * recortes se memorizan, así que un tramo que ya terminó conserva la MISMA referencia de array en
 * los siguientes pasos. Eso es lo que permite que, mientras se dibuja un tramo, el resto del
 * trazado no se reenvíe al mapa ni se remonten sus marcadores.
 *
 * Se re-dispara en dos situaciones distintas, y las trata de forma distinta:
 * - **Viaje nuevo** (cambia `tripKey`): reinicia todo y anima la secuencia completa.
 * - **Hidratación tardía** (mismo viaje, un tramo que estaba vacío ya resolvió su geometría vía
 *   OSRM): anima SOLO los tramos pendientes y conserva lo ya dibujado.
 */
export function useAnimatedRouteDrawing(
  tripKey: string | null,
  segments: AnimatedRouteSegmentInput[],
  opts: { totalDurationMs?: number } = {}
): UseAnimatedRouteDrawingResult {
  const { totalDurationMs = TOTAL_DRAW_MS } = opts;
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;

  // Puntos revelados de cada tramo. `Number.POSITIVE_INFINITY` = tramo completo.
  const [drawnCountById, setDrawnCountById] = useState<Record<string, number>>({});
  const drawnCountRef = useRef(drawnCountById);
  drawnCountRef.current = drawnCountById;

  const [activeSegmentIndex, setActiveSegmentIndex] = useState(-1);
  const frameRef = useRef<number | null>(null);
  const lastTripKeyRef = useRef<string | null>(null);

  const hydrationKey = buildHydrationKey(segments);

  useEffect(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }

    if (!tripKey) {
      lastTripKeyRef.current = null;
      setDrawnCountById({});
      setActiveSegmentIndex(-1);
      return;
    }

    const isNewTrip = lastTripKeyRef.current !== tripKey;
    lastTripKeyRef.current = tripKey;

    // Tramos que hay que animar en esta pasada: todos en un viaje nuevo, solo los pendientes en una
    // hidratación tardía. Sin geometría todavía no se anima nada (lo recogerá la siguiente pasada).
    const pending = segmentsRef.current
      .map((segment, index) => ({ ...segment, index }))
      .filter((segment) => {
        if (segment.coordinates.length < 2) {
          return false;
        }
        if (isNewTrip) {
          return true;
        }
        const drawn = drawnCountRef.current[segment.id] ?? 0;
        return drawn < segment.coordinates.length;
      });

    if (isNewTrip) {
      setDrawnCountById(Object.fromEntries(segmentsRef.current.map((segment) => [segment.id, 0])));
    }

    if (pending.length === 0) {
      setActiveSegmentIndex(-1);
      return;
    }

    // Reparto del presupuesto por longitud: los tramos largos tardan más en dibujarse que los
    // cortos, y el viaje entero termina dentro del presupuesto sin importar cuántos tramos tenga.
    const totalPoints = pending.reduce((acc, segment) => acc + segment.coordinates.length, 0) || 1;
    const durations = pending.map((segment) =>
      Math.max(MIN_SEGMENT_MS, (segment.coordinates.length / totalPoints) * totalDurationMs)
    );

    let cursor = 0;
    let segmentStartedAt = 0;
    let lastPublishedAt = 0;
    let lastPublishedCount = -1;
    let cancelled = false;

    const publish = (id: string, count: number) => {
      setDrawnCountById((current) => (current[id] === count ? current : { ...current, [id]: count }));
    };

    const step = (now: number) => {
      if (cancelled) {
        return;
      }
      if (cursor >= pending.length) {
        setActiveSegmentIndex(-1);
        frameRef.current = null;
        return;
      }

      const segment = pending[cursor];
      const total = segment.coordinates.length;

      if (segmentStartedAt === 0) {
        segmentStartedAt = now;
        lastPublishedAt = 0;
        lastPublishedCount = -1;
        setActiveSegmentIndex(segment.index);
      }

      const progress = Math.min(1, (now - segmentStartedAt) / durations[cursor]);
      const count = Math.max(2, Math.round(easeInOutCubic(progress) * total));

      // Se publica como mucho una vez cada `FRAME_INTERVAL_MS`, y solo si el recorte cambió.
      const dueByTime = now - lastPublishedAt >= FRAME_INTERVAL_MS;
      if ((dueByTime && count !== lastPublishedCount) || progress >= 1) {
        publish(segment.id, progress >= 1 ? total : count);
        lastPublishedAt = now;
        lastPublishedCount = count;
      }

      if (progress >= 1) {
        cursor += 1;
        segmentStartedAt = 0;
      }

      frameRef.current = requestAnimationFrame(step);
    };

    frameRef.current = requestAnimationFrame(step);

    return () => {
      cancelled = true;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
    // `hydrationKey` entra en las deps para recoger los tramos que resuelven tarde; los tramos en
    // sí se leen vía `segmentsRef` en cada turno para no reiniciar en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripKey, hydrationKey, totalDurationMs]);

  // Recortes memorizados: mientras un tramo no cambie de longitud visible, devuelve EXACTAMENTE el
  // mismo array. De eso depende que el mapa no reprocese los tramos quietos en cada paso.
  const sliceCacheRef = useRef(new Map<string, { source: MapCoordinate[]; count: number; value: MapCoordinate[] }>());
  const sliceOf = useCallback((id: string, source: MapCoordinate[], count: number) => {
    const cached = sliceCacheRef.current.get(id);
    if (cached && cached.source === source && cached.count === count) {
      return cached.value;
    }
    const value = count >= source.length ? source : source.slice(0, count);
    sliceCacheRef.current.set(id, { source, count, value });
    return value;
  }, []);

  const visibleById = useMemo(() => {
    const out: Record<string, MapCoordinate[]> = {};
    segments.forEach((segment) => {
      const count = drawnCountById[segment.id] ?? 0;
      out[segment.id] = count <= 0 ? EMPTY_COORDINATES : sliceOf(segment.id, segment.coordinates, count);
    });
    return out;
  }, [segments, drawnCountById, sliceOf]);

  const completedById = useMemo(() => {
    const out: Record<string, boolean> = {};
    segments.forEach((segment) => {
      out[segment.id] =
        segment.coordinates.length >= 2 && (drawnCountById[segment.id] ?? 0) >= segment.coordinates.length;
    });
    return out;
  }, [segments, drawnCountById]);

  return { visibleById, completedById, activeSegmentIndex, isAnimating: activeSegmentIndex !== -1 };
}

const EMPTY_COORDINATES: MapCoordinate[] = [];
