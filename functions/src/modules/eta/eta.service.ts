import axios from "axios";
import { logger } from "firebase-functions";
import { HttpsError } from "firebase-functions/v2/https";
import { CalculateETARequest, ETAResult, LatLng } from "../../types/eta";
import { decodePolyline } from "../../utils/polyline";
import {
  ETACacheKey,
  getDirectionsFromCache,
  getETAFromCache,
  getProviderUsage,
  incrementProviderUsage,
  saveDirectionsToCache,
  saveETAToCache,
  usageDayKey,
} from "./eta.repository";
import {
  LatLngPoint,
  downsample,
  polylineLengthMeters,
  projectOntoPolyline,
  sliceBetween,
} from "./route-corridor";
import { MAX_ROUTE_WAYPOINTS, resolveCorridorDuration } from "./traffic-provider";

const OSRM_BASE_URL = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
const NOMINATIM_BASE_URL = process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org";
const NOMINATIM_USER_AGENT = process.env.NOMINATIM_USER_AGENT || "BusNow/1.0 (+https://github.com/edwardperxz/BusNow)";

interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: string;
  steps?: Array<{
    distance: number;
    duration: number;
    name?: string;
    geometry: string;
  }>;
}

interface GeocodedPoint {
  latitude: number;
  longitude: number;
  address: string;
}

function formatDistanceText(distanceMeters: number): string {
  if (distanceMeters >= 1000) {
    const km = distanceMeters / 1000;
    return `${km.toFixed(1).replace(".", ",")} km`;
  }
  return `${Math.round(distanceMeters)} m`;
}

function formatDurationText(durationSeconds: number): string {
  const minutes = Math.max(1, Math.round(durationSeconds / 60));
  if (minutes < 60) {
    return `${minutes} min`;
  }

  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hours} h ${rem} min` : `${hours} h`;
}

async function requestOsrmRoute(
  origin: { latitude: number; longitude: number },
  destination: { latitude: number; longitude: number }
): Promise<OsrmRoute> {
  const coordinates = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;

  const response = await axios.get(`${OSRM_BASE_URL}/route/v1/driving/${coordinates}`, {
    params: {
      alternatives: false,
      overview: "full",
      steps: true,
      geometries: "polyline",
    },
    timeout: 10000,
  });

  const route = response.data?.routes?.[0];
  if (response.data?.code !== "Ok" || !route) {
    throw new HttpsError("failed-precondition", `OSRM route error: ${response.data?.code || "UNKNOWN"}`);
  }

  return {
    distance: Number(route.distance || 0),
    duration: Number(route.duration || 0),
    geometry: String(route.geometry || ""),
    steps: Array.isArray(route.legs?.[0]?.steps)
      ? route.legs[0].steps.map((step: any) => ({
          distance: Number(step.distance || 0),
          duration: Number(step.duration || 0),
          name: String(step.name || ""),
          geometry: String(step.geometry || ""),
        }))
      : [],
  };
}

async function geocodeAddress(query: string): Promise<GeocodedPoint> {
  const response = await axios.get(`${NOMINATIM_BASE_URL}/search`, {
    params: {
      q: query,
      format: "jsonv2",
      limit: 1,
      addressdetails: 1,
      "accept-language": "es",
    },
    headers: {
      "User-Agent": NOMINATIM_USER_AGENT,
    },
    timeout: 10000,
  });

  const item = Array.isArray(response.data) ? response.data[0] : null;
  if (!item) {
    throw new HttpsError("failed-precondition", "No se encontraron coordenadas para la dirección");
  }

  const latitude = Number(item.lat);
  const longitude = Number(item.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new HttpsError("failed-precondition", "Respuesta inválida de geocodificación");
  }

  return {
    latitude,
    longitude,
    address: String(item.display_name || query),
  };
}

/** Tolerancia antes de declarar que el bus rebasó la parada (misma que usa el cliente). */
const PASSED_STOP_TOLERANCE_METERS = 50;

/**
 * Distancia máxima entre el bus y el trazado para considerar que va sobre la ruta. Por encima
 * (desvío, GPS malo, bus fuera de servicio) se ignora el corredor y se rutea libremente.
 */
const MAX_OFF_ROUTE_METERS = 250;

/** Segundos que el bus se detiene en cada parada intermedia (subida/bajada de pasajeros). */
const DWELL_SECONDS_PER_STOP = Number(process.env.ETA_DWELL_SECONDS_PER_STOP || 20);

/** Tope diario de llamadas al proveedor de tráfico de pago; superado, se degrada a OSRM. */
const TRAFFIC_DAILY_LIMIT = Number(process.env.GOOGLE_ROUTES_DAILY_LIMIT || 8000);

const TRAFFIC_PROVIDER = "google_routes";

interface Corridor {
  /** Waypoints del tramo obligado bus→parada, listos para el proveedor de ruteo. */
  waypoints: LatLngPoint[];
  busAlongMeters: number;
  stopAlongMeters: number;
  lengthMeters: number;
}

/**
 * Construye el tramo del trazado que el bus debe recorrer para llegar a la parada.
 * Devuelve `null` cuando no hay trazado utilizable (se ruteará libremente) y `{ busPassed: true }`
 * cuando el bus ya dejó atrás la parada: en ese caso no existe un ETA honesto que dar.
 */
function buildCorridor(
  busLocation: LatLng,
  stopLocation: LatLng,
  routePolyline?: string
): { corridor: Corridor | null; busPassed: boolean } {
  if (!routePolyline) {
    return { corridor: null, busPassed: false };
  }

  let points: LatLngPoint[];
  try {
    points = decodePolyline(routePolyline);
  } catch {
    return { corridor: null, busPassed: false };
  }

  if (points.length < 2) {
    return { corridor: null, busPassed: false };
  }

  const busProjection = projectOntoPolyline(busLocation, points);
  const stopProjection = projectOntoPolyline(stopLocation, points);

  if (!busProjection || !stopProjection) {
    return { corridor: null, busPassed: false };
  }

  // Bus lejos del trazado: la proyección no es fiable, mejor ruteo libre que un corredor inventado.
  if (busProjection.distanceMeters > MAX_OFF_ROUTE_METERS) {
    return { corridor: null, busPassed: false };
  }

  if (busProjection.alongMeters > stopProjection.alongMeters + PASSED_STOP_TOLERANCE_METERS) {
    return { corridor: null, busPassed: true };
  }

  const slice = sliceBetween(points, busProjection.alongMeters, stopProjection.alongMeters);
  if (slice.length < 2) {
    return { corridor: null, busPassed: false };
  }

  // Los extremos exactos son la posición real del bus y de la parada, no sus proyecciones:
  // así el proveedor arranca donde está el bus y termina donde espera el pasajero.
  const waypoints = downsample(slice, MAX_ROUTE_WAYPOINTS);
  waypoints[0] = { latitude: busLocation.latitude, longitude: busLocation.longitude };
  waypoints[waypoints.length - 1] = {
    latitude: stopLocation.latitude,
    longitude: stopLocation.longitude,
  };

  return {
    corridor: {
      waypoints,
      busAlongMeters: busProjection.alongMeters,
      stopAlongMeters: stopProjection.alongMeters,
      lengthMeters: polylineLengthMeters(slice),
    },
    busPassed: false,
  };
}

/** Comprueba el contador diario antes de gastar en el proveedor de pago. */
async function isTrafficBudgetAvailable(nowMs: number): Promise<boolean> {
  if (TRAFFIC_DAILY_LIMIT <= 0) return false;

  try {
    const used = await getProviderUsage(usageDayKey(nowMs), TRAFFIC_PROVIDER);
    return used < TRAFFIC_DAILY_LIMIT;
  } catch (error) {
    // Sin contador legible se prefiere no gastar: OSRM sigue dando un ETA razonable.
    logger.warn("No se pudo leer la cuota del proveedor de tráfico", {
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

function formatCoordinate(point: LatLng): string {
  return `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`;
}

export async function calculateETAService(payload: CalculateETARequest): Promise<ETAResult> {
  const { busLocation, stopLocation, routePolyline, stopsAheadCount, routeId } = payload;
  const nowMs = Date.now();

  const { corridor, busPassed } = buildCorridor(busLocation, stopLocation, routePolyline);

  if (busPassed) {
    // El bus ya dejó atrás la parada. Devolver un número aquí sería mentir: la UI debe decirlo.
    return {
      durationSeconds: 0,
      durationText: "",
      distanceMeters: 0,
      distanceText: "",
      polyline: "",
      startAddress: formatCoordinate(busLocation),
      endAddress: formatCoordinate(stopLocation),
      freeFlowDurationSeconds: 0,
      trafficFactor: 1,
      source: "estimate",
      busPassed: true,
      calculatedAtMs: nowMs,
    };
  }

  const cacheKey: ETACacheKey = {
    routeId,
    busAlongMeters: corridor?.busAlongMeters,
    stopAlongMeters: corridor?.stopAlongMeters,
    busLat: busLocation.latitude,
    busLng: busLocation.longitude,
    stopLat: stopLocation.latitude,
    stopLng: stopLocation.longitude,
  };

  const cached = await getETAFromCache(cacheKey);
  if (cached) return cached;

  const waypoints: LatLngPoint[] = corridor?.waypoints ?? [
    { latitude: busLocation.latitude, longitude: busLocation.longitude },
    { latitude: stopLocation.latitude, longitude: stopLocation.longitude },
  ];

  const apiKey = process.env.GOOGLE_ROUTES_API_KEY || "";
  const trafficAllowed = apiKey ? await isTrafficBudgetAvailable(nowMs) : false;

  const corridorDuration = await resolveCorridorDuration(waypoints, { apiKey, trafficAllowed });

  if (corridorDuration.source === "traffic") {
    incrementProviderUsage(usageDayKey(nowMs), TRAFFIC_PROVIDER).catch(() => {});
  }

  // Tiempo de detención en las paradas intermedias: el bus no viaja como un coche particular.
  const dwellSeconds = Math.max(0, Math.round(stopsAheadCount ?? 0)) * DWELL_SECONDS_PER_STOP;

  const durationSeconds = Math.max(30, Math.round(corridorDuration.durationSeconds + dwellSeconds));
  const freeFlowDurationSeconds = Math.max(
    30,
    Math.round(corridorDuration.freeFlowDurationSeconds + dwellSeconds)
  );
  // Factor real de tráfico del tramo: con qué holgura se recorre frente al flujo libre.
  const trafficFactor =
    freeFlowDurationSeconds > 0
      ? Number((durationSeconds / freeFlowDurationSeconds).toFixed(2))
      : 1;

  const distanceMeters = Math.round(
    corridorDuration.distanceMeters || corridor?.lengthMeters || 0
  );

  const result: ETAResult = {
    durationSeconds,
    durationText: formatDurationText(durationSeconds),
    distanceMeters,
    distanceText: formatDistanceText(distanceMeters),
    polyline: corridorDuration.polyline,
    startAddress: formatCoordinate(busLocation),
    endAddress: formatCoordinate(stopLocation),
    freeFlowDurationSeconds,
    trafficFactor,
    source: corridorDuration.source,
    busPassed: false,
    calculatedAtMs: nowMs,
  };

  // Guardar en cache en background para no bloquear la respuesta
  saveETAToCache(cacheKey, result).catch(() => {});

  return result;
}

export interface RouteDirectionsResult {
  polyline: string;
  origin: { latitude: number; longitude: number; address: string };
  destination: { latitude: number; longitude: number; address: string };
}

export async function getRouteDirectionsService(
  origin: string,
  destination: string
): Promise<RouteDirectionsResult> {
  // Cache primero: evita 2 geocodificaciones + 1 OSRM cuando se repite el mismo par origen/destino.
  const cached = await getDirectionsFromCache<RouteDirectionsResult>(origin, destination);
  if (cached) return cached;

  const originPoint = await geocodeAddress(origin);
  const destinationPoint = await geocodeAddress(destination);
  const route = await requestOsrmRoute(originPoint, destinationPoint);

  const result: RouteDirectionsResult = {
    polyline: route.geometry || "",
    origin: {
      latitude: originPoint.latitude,
      longitude: originPoint.longitude,
      address: originPoint.address,
    },
    destination: {
      latitude: destinationPoint.latitude,
      longitude: destinationPoint.longitude,
      address: destinationPoint.address,
    },
  };

  // Guardar en cache en background para no bloquear la respuesta.
  saveDirectionsToCache(origin, destination, result).catch(() => {});

  return result;
}
