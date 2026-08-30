import { useEffect, useMemo, useState } from 'react';

import type { MapCoordinate } from '../types';
import { resolveRoadRouteCoordinates } from '../utils/roadRoute';

interface UseRoadRouteCoordinatesParams {
  /** Paradas por las que debe pasar el trazado (en orden). */
  stops: MapCoordinate[];
  /** Polyline codificada almacenada de la ruta (opcional). */
  encodedPolyline?: string | null;
}

/**
 * Envoltorio en React de `resolveRoadRouteCoordinates`: mantiene la firma que ya consumen las
 * pantallas de rutas. La lógica vive en `utils/roadRoute.ts` para poder reutilizarla desde la
 * hidratación del itinerario, que resuelve N tramos desde un único efecto.
 */
export function useRoadRouteCoordinates({ stops, encodedPolyline }: UseRoadRouteCoordinatesParams): MapCoordinate[] {
  const [coordinates, setCoordinates] = useState<MapCoordinate[]>([]);

  // Clave estable del conjunto de paradas: evita re-ejecutar el efecto cuando el array cambia de
  // identidad pero no de contenido (el llamador puede recrearlo en cada render).
  const stopsKey = useMemo(
    () => stops.map((stop) => `${stop.latitude.toFixed(6)},${stop.longitude.toFixed(6)}`).join('|'),
    [stops]
  );

  useEffect(() => {
    let cancelled = false;

    void resolveRoadRouteCoordinates({ stops, encodedPolyline }).then((resolved) => {
      if (!cancelled) {
        setCoordinates(resolved);
      }
    });

    return () => {
      cancelled = true;
    };
    // `stopsKey` representa el contenido de `stops`; se omite `stops` de las deps a propósito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsKey, encodedPolyline]);

  return coordinates;
}
