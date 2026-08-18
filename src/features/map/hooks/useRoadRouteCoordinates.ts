import { useEffect, useMemo, useState } from 'react';

import { MapCoordinate } from '../types';
import { decodePolyline } from '../../../utils/polyline';
import { getRoadDirectionsThroughWaypoints } from '../../../services/mapProviders';
import { isDecodedPolylineNearStops } from '../utils/polylineValidation';

interface UseRoadRouteCoordinatesParams {
  /** Paradas por las que debe pasar el trazado (en orden). */
  stops: MapCoordinate[];
  /** Polyline codificada almacenada de la ruta (opcional). */
  encodedPolyline?: string | null;
}

/**
 * Construye el trazado de una ruta de bus siguiendo las carreteras del mapa (no líneas rectas),
 * exactamente igual que el mapa principal:
 *   1. Usa la polyline almacenada SOLO si es válida y coherente con las paradas.
 *   2. Si es corrupta o no existe, la traza por carretera con OSRM pasando por las paradas.
 *   3. Si OSRM falla, cae a la línea recta entre paradas.
 *
 * Mantener esta lógica compartida evita que el mapa de rutas y el mapa principal se desincronicen.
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

    // Se usa la polyline almacenada SOLO si es válida y coherente con las paradas.
    // Si es corrupta (puntos fuera de la zona de las paradas), se ignora y se traza con OSRM.
    if (encodedPolyline) {
      try {
        const decoded = decodePolyline(encodedPolyline);
        if (decoded.length >= 2 && (stops.length < 2 || isDecodedPolylineNearStops(decoded, stops))) {
          setCoordinates(decoded);
          return;
        }
      } catch {
        // Polyline inválida: se recurre a OSRM con las paradas.
      }
    }

    if (stops.length < 2) {
      setCoordinates(stops);
      return;
    }

    const buildRoadRoute = async () => {
      try {
        const directions = await getRoadDirectionsThroughWaypoints({ waypoints: stops, profile: 'driving' });
        if (!cancelled) {
          setCoordinates(decodePolyline(directions.polyline));
        }
      } catch (error) {
        console.warn('[Map] No se pudo trazar la ruta por carretera. Usando línea directa.', error);
        if (!cancelled) {
          setCoordinates(stops);
        }
      }
    };

    void buildRoadRoute();

    return () => {
      cancelled = true;
    };
    // `stopsKey` representa el contenido de `stops`; se omite `stops` de las deps a propósito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsKey, encodedPolyline]);

  return coordinates;
}
