import { useEffect, useRef, useState } from 'react';

import type { MapCoordinate } from '../types';
import { getRoadDirections } from '../../../services/mapProviders';
import { decodePolyline } from '../../../utils/polyline';
import { sanitizeCoordinates } from '../../../utils/geo';
import { MAX_ALIGHT_WALK_METERS } from '../../../services/supabaseTransport';
import { buildBusTrace } from '../utils/busTrace';
import { resolveRoadRouteCoordinates } from '../utils/roadRoute';
import { buildLegTraceCoordinates } from './buildLegTrace';
import { isBusLeg } from './types';
import type { TripLeg, TripPlan } from './types';

export interface TripLegGeometry {
  coordinates: MapCoordinate[];
  /** `fallback` = línea recta provisional; `ready` = geometría real por carretera/acera. */
  status: 'fallback' | 'ready';
}

export type TripGeometry = Record<string, TripLegGeometry>;

/** Línea recta extremo a extremo: lo que se dibuja mientras OSRM responde. */
function fallbackGeometry(leg: TripLeg): TripLegGeometry {
  // Saneada por el mismo motivo que la geometría real: esta recta se dibuja y se encuadra desde el
  // primer frame, antes de que OSRM conteste.
  return {
    coordinates: sanitizeCoordinates([leg.from.coordinate, leg.to.coordinate]),
    status: 'fallback',
  };
}

function buildFallbackGeometry(plan: TripPlan | null): TripGeometry {
  if (!plan) {
    return {};
  }
  return Object.fromEntries(plan.legs.map((leg) => [leg.id, fallbackGeometry(leg)]));
}

/**
 * Clave geométrica de un tramo: identifica la GEOMETRÍA, no el tramo dentro del viaje. Dos viajes
 * distintos que comparten el mismo trayecto reutilizan el resultado cacheado, así que cambiar de
 * destino no vuelve a pedir a OSRM lo que ya se resolvió.
 */
function geometryCacheKey(leg: TripLeg): string {
  if (isBusLeg(leg)) {
    const anchor = leg.alightPoint
      ? `${leg.alightPoint.latitude.toFixed(5)},${leg.alightPoint.longitude.toFixed(5)}`
      : leg.alightStop.id;
    return `bus:${leg.route.id}:${leg.boardStop.id}:${leg.alightStop.id}:${anchor}`;
  }
  const { from, to } = leg;
  return `foot:${from.coordinate.latitude.toFixed(5)},${from.coordinate.longitude.toFixed(5)}->${to.coordinate.latitude.toFixed(5)},${to.coordinate.longitude.toFixed(5)}`;
}

/**
 * Geometría real de un tramo, ya saneada.
 *
 * Este es el punto por el que entran al mapa TODAS las coordenadas del viaje, y por tanto el sitio
 * donde hay que descartar las imposibles: el trazo del bus se deriva del polyline guardado en
 * Supabase (`leg.route.polyline`), que es un dato que se ha corrompido antes — de ahí el script
 * `db:fix-polylines`. Un punto malo no se queda en un trazo feo: acaba en el rectángulo de encuadre
 * y tira el mapa nativo. Ver `isRenderableCoordinate` en utils/geo.
 */
async function resolveLegGeometry(leg: TripLeg): Promise<MapCoordinate[]> {
  return sanitizeCoordinates(await resolveLegGeometryRaw(leg));
}

async function resolveLegGeometryRaw(leg: TripLeg): Promise<MapCoordinate[]> {
  if (!isBusLeg(leg)) {
    // Caminata: acera real con el perfil peatonal de OSRM.
    const directions = await getRoadDirections({
      origin: leg.from.coordinate,
      destination: leg.to.coordinate,
      profile: 'foot',
    });
    return decodePolyline(directions.polyline);
  }

  const coordinates = await resolveRoadRouteCoordinates({
    stops: buildLegTraceCoordinates(
      {
        route: leg.route,
        routeStops: leg.routeStops,
        originStop: leg.boardStop,
        destinationStop: leg.alightStop,
        stopsOnPath: leg.routeStops.map((item) => item.stop),
        approxDistanceMeters: leg.distanceMeters,
        approxDurationSeconds: leg.durationSeconds,
      },
      leg.isLastBusLeg
    ),
    encodedPolyline: leg.route.polyline,
  });

  // El trazo se engancha hasta donde realmente se baja el pasajero: el punto sobre el trazado si la
  // ruta pasa junto al destino sin parada formal, y la parada de bajada en cualquier otro caso.
  const alightAnchor = leg.alightPoint
    ? { lat: leg.alightPoint.latitude, lng: leg.alightPoint.longitude }
    : leg.alightStop;
  return buildBusTrace(coordinates, leg.to.coordinate, alightAnchor, MAX_ALIGHT_WALK_METERS);
}

/**
 * Tope de trayectos cacheados. Cada entrada es una polilínea completa (miles de puntos en una ruta
 * interurbana), así que un caché que solo crece va sumando megabytes durante toda la sesión. Con
 * este límite se descarta la entrada más antigua, que es justo la que ya no se va a volver a pedir.
 */
const GEOMETRY_CACHE_LIMIT = 40;

function rememberGeometry(cache: Map<string, MapCoordinate[]>, key: string, coordinates: MapCoordinate[]) {
  cache.set(key, coordinates);
  while (cache.size > GEOMETRY_CACHE_LIMIT) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) {
      return;
    }
    cache.delete(oldestKey);
  }
}

/**
 * Geometría dibujable de cada tramo del itinerario, hidratada de forma incremental.
 *
 * Cada tramo nace con una línea recta (`fallback`) en el MISMO render en que aparece el viaje, así
 * que el itinerario se ve completo desde el primer frame y nunca queda un hueco si un tramo tarda
 * en resolverse. Después, cada tramo se sustituye por su geometría real en cuanto llega.
 */
export function useTripPlanGeometry(plan: TripPlan | null): TripGeometry {
  const [geometry, setGeometry] = useState<TripGeometry>(() => buildFallbackGeometry(plan));
  const cacheRef = useRef<Map<string, MapCoordinate[]>>(new Map());
  const planIdRef = useRef<string | null>(plan?.id ?? null);

  // Viaje nuevo: se reemplaza la geometría por las rectas provisionales ANTES de pintar, para no
  // arrastrar en pantalla los tramos del viaje anterior.
  if (planIdRef.current !== (plan?.id ?? null)) {
    planIdRef.current = plan?.id ?? null;
    setGeometry(buildFallbackGeometry(plan));
  }

  // El objeto `plan` se reconstruye con cada tick del GPS (el origen del pasajero entra en él),
  // pero su `id` solo cambia cuando cambia el viaje de verdad. El efecto se engancha al `id` y lee
  // el plan por referencia: si dependiera del objeto, cada actualización de ubicación relanzaría
  // todas las peticiones de geometría y el mapa se quedaría redibujándose sin parar.
  const planRef = useRef(plan);
  planRef.current = plan;

  useEffect(() => {
    const currentPlan = planRef.current;
    if (!currentPlan) {
      return;
    }
    let cancelled = false;

    // Todos los tramos se resuelven en paralelo y se publican en cuanto cada uno llega: un tramo
    // lento no retrasa a los demás.
    currentPlan.legs.forEach((leg) => {
      const cacheKey = geometryCacheKey(leg);
      const cached = cacheRef.current.get(cacheKey);
      if (cached) {
        setGeometry((current) => ({ ...current, [leg.id]: { coordinates: cached, status: 'ready' } }));
        return;
      }

      void resolveLegGeometry(leg)
        .then((coordinates) => {
          if (coordinates.length < 2) {
            return;
          }
          rememberGeometry(cacheRef.current, cacheKey, coordinates);
          if (!cancelled) {
            setGeometry((current) =>
              // El viaje pudo cambiar mientras OSRM respondía: solo se aplica si el tramo sigue vivo.
              current[leg.id] ? { ...current, [leg.id]: { coordinates, status: 'ready' } } : current
            );
          }
        })
        .catch((error) => {
          // Sin geometría real el tramo se queda con su línea recta: se sigue viendo el itinerario.
          console.warn('[Map] No se pudo trazar el tramo del viaje. Se mantiene la línea directa.', error);
        });
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan?.id]);

  return geometry;
}
