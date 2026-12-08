import { useQuery } from '@tanstack/react-query';

import {
  findNearbyBoardingOptions,
  type FindNearbyBoardingOptionsInput,
  type NearbyBoardingOption,
} from '../services/supabaseTransport';

export type { NearbyBoardingOption } from '../services/supabaseTransport';

interface Coordinate {
  latitude: number;
  longitude: number;
}

interface UseNearbyBoardingOptionsResult {
  data: NearbyBoardingOption[];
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
 * Lista las rutas que el usuario puede tomar cerca de su ubicación (una tarjeta por ruta, con su
 * parada de abordaje) SIN calcular el ETA. El tiempo de llegada del bus se resuelve solo cuando el
 * usuario selecciona una tarjeta.
 */
export function useNearbyBoardingOptions(
  location: Coordinate | null,
  options: FindNearbyBoardingOptionsInput = {}
): UseNearbyBoardingOptionsResult {
  const { stopRadius, maxOptions } = options;
  const lat = location ? roundCoord(location.latitude) : null;
  const lng = location ? roundCoord(location.longitude) : null;

  const query = useQuery({
    queryKey: ['nearby-boarding', lat, lng, stopRadius ?? null, maxOptions ?? null],
    queryFn: () =>
      lat !== null && lng !== null
        ? findNearbyBoardingOptions({ latitude: lat, longitude: lng }, options)
        : Promise.resolve([]),
    enabled: lat !== null && lng !== null,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  return {
    data: query.data ?? [],
    loading: query.isLoading || query.isFetching,
    error: query.error ?? (query.isPaused && !query.data ? query.failureReason ?? new Error('offline') : null),
    refetch: () => {
      void query.refetch();
    },
  };
}

export default useNearbyBoardingOptions;
