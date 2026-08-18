import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';

import { MapCoordinate } from '../types';

export interface AnimatedRouteSegmentInput {
  id: string;
  coordinates: MapCoordinate[];
}

interface AnimatedSegmentState {
  visibleCoordinates: MapCoordinate[];
  isComplete: boolean;
}

interface UseAnimatedRouteDrawingResult {
  visibleById: Record<string, MapCoordinate[]>;
  completedById: Record<string, boolean>;
  activeSegmentIndex: number;
  isAnimating: boolean;
}

/**
 * Revela progresivamente (~segmentDurationMs por tramo) las coordenadas de una secuencia de
 * tramos ya resueltos (bus/caminata), tramo por tramo y en orden. Se dispara solo cuando cambia
 * `tripKey` (no en cada render ni cuando un tramo termina de resolverse vía OSRM); los tramos
 * leen sus coordenadas más recientes en el momento en que les toca animarse (vía ref), así que un
 * tramo que aún no resolvió su trazado cuando comienza su turno simplemente no anima (queda vacío
 * hasta que llegue, en vez de bloquear la secuencia).
 */
export function useAnimatedRouteDrawing(
  tripKey: string | null,
  segments: AnimatedRouteSegmentInput[],
  opts: { segmentDurationMs?: number } = {}
): UseAnimatedRouteDrawingResult {
  const { segmentDurationMs = 700 } = opts;
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;

  const [state, setState] = useState<Record<string, AnimatedSegmentState>>({});
  const [activeSegmentIndex, setActiveSegmentIndex] = useState(-1);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const animationRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    animationRef.current?.stop();
    progressAnim.setValue(0);

    if (!tripKey) {
      setState({});
      setActiveSegmentIndex(-1);
      return;
    }

    let cancelled = false;

    function animateOneSegment(id: string, coordinates: MapCoordinate[]): Promise<void> {
      return new Promise((resolve) => {
        if (coordinates.length < 2) {
          setState((prev) => ({ ...prev, [id]: { visibleCoordinates: coordinates, isComplete: true } }));
          resolve();
          return;
        }
        progressAnim.setValue(0);
        const listenerId = progressAnim.addListener(({ value }) => {
          const count = Math.max(2, Math.round(value * coordinates.length));
          setState((prev) => ({
            ...prev,
            [id]: { visibleCoordinates: coordinates.slice(0, count), isComplete: value >= 1 },
          }));
        });
        animationRef.current = Animated.timing(progressAnim, {
          toValue: 1,
          duration: segmentDurationMs,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: false,
        });
        animationRef.current.start(() => {
          progressAnim.removeListener(listenerId);
          resolve();
        });
      });
    }

    async function playSequential() {
      const order = segmentsRef.current.map((segment) => segment.id);
      setState(Object.fromEntries(order.map((id) => [id, { visibleCoordinates: [], isComplete: false }])));
      for (let i = 0; i < order.length; i += 1) {
        if (cancelled) return;
        setActiveSegmentIndex(i);
        const segment = segmentsRef.current.find((candidate) => candidate.id === order[i]);
        await animateOneSegment(order[i], segment?.coordinates ?? []);
      }
      if (!cancelled) {
        setActiveSegmentIndex(-1);
      }
    }

    void playSequential();

    return () => {
      cancelled = true;
      animationRef.current?.stop();
    };
    // Se re-dispara solo por `tripKey`: los tramos se leen vía `segmentsRef` en cada turno.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripKey, segmentDurationMs]);

  const visibleById = useMemo(() => {
    const out: Record<string, MapCoordinate[]> = {};
    Object.entries(state).forEach(([id, segmentState]) => {
      out[id] = segmentState.visibleCoordinates;
    });
    return out;
  }, [state]);

  const completedById = useMemo(() => {
    const out: Record<string, boolean> = {};
    Object.entries(state).forEach(([id, segmentState]) => {
      out[id] = segmentState.isComplete;
    });
    return out;
  }, [state]);

  return { visibleById, completedById, activeSegmentIndex, isAnimating: activeSegmentIndex !== -1 };
}
