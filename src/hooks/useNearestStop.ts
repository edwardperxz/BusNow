import { useQuery } from '@tanstack/react-query';

import {
  findNearbyTransport,
  type FindNearbyTransportOptions,
  type NearbyTransportResult,
} from '../services/supabaseTransport';

export type { NearbyTransportResult } from '../services/supabaseTransport';

interface Coordinate {
  latitude: number;
  longitude: number;
}

interface UseNearestStopResult {
  data: NearbyTransportResult | null;
  loading: boolean;
  error: unknown;
  refetch: () => void;
}

// Redondeo de coordenadas para la clave de caché: ~11 m de resolución. Evita refetchear en cada
// micro-movimiento del GPS mientras sigue reaccionando a desplazamientos reales del usuario.
function roundCoord(value: number) {
  return Math.round(value * 10000) / 10000;
}

/**
 * Detecta la parada/ruta más cercana a la ubicación del usuario para el Modo ETA / Híbrido.
 *
 * - Parada a ≤200 m → se usa esa parada como objetivo del ETA.
 * - Sin parada, pero una ruta pasa a ≤400 m → se proyecta la ubicación sobre esa ruta.
 * - Nada cerca → `data` es `null` ("no hay rutas cerca de ti").
 *
 * Consulta Supabase (`stops`, `route_stops`, `routes`) a través del grafo de transporte cacheado.
 */
export function useNearestStop(
  location: Coordinate | null,
  options: FindNearbyTransportOptions = {}
): UseNearestStopResult {
  const { stopRadius, routeRadius } = options;
  const lat = location ? roundCoord(location.latitude) : null;
  const lng = location ? roundCoord(location.longitude) : null;

  const query = useQuery({
    queryKey: ['nearest-transport', lat, lng, stopRadius ?? null, routeRadius ?? null],
    queryFn: () =>
      lat !== null && lng !== null
        ? findNearbyTransport({ latitude: lat, longitude: lng }, options)
        : Promise.resolve(null),
    enabled: lat !== null && lng !== null,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  return {
    data: query.data ?? null,
    loading: query.isLoading || query.isFetching,
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
  };
}

export default useNearestStop;
