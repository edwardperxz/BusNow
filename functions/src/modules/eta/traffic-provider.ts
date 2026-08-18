/**
 * Proveedores de duración de viaje sobre el corredor de la ruta.
 *
 * Cascada, de mejor a peor, con el origen marcado en el resultado (`source`) para que la UI pueda
 * comunicar la confianza sin mentir:
 *
 *   1. `traffic`  — Google Routes API v2 (`computeRoutes`) con `TRAFFIC_AWARE`: duración con el
 *                   tráfico del momento + `staticDuration` (flujo libre) para derivar el factor.
 *   2. `route`    — OSRM público sobre los MISMOS waypoints: sigue el recorrido real pero sin
 *                   tráfico. Gratis y sin key; es el respaldo cuando Google falla o se agota la cuota.
 *   3. `estimate` — distancia del corredor ÷ velocidad media urbana. Último recurso para no dejar
 *                   al pasajero sin ningún número.
 */

import axios from "axios";
import { logger } from "firebase-functions";
import { LatLngPoint, polylineLengthMeters } from "./route-corridor";

const GOOGLE_ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
const OSRM_BASE_URL = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";

/**
 * Google Routes acepta como máximo 25 puntos por petición (origen + destino + 23 intermedios).
 * El corredor se submuestrea a este total antes de llamar.
 */
export const MAX_ROUTE_WAYPOINTS = 25;

/** Velocidad media urbana de respaldo (km/h) cuando no hay ningún proveedor disponible. */
const FALLBACK_SPEED_KMH = 22;

/** Timeout corto: la cascada ya es el respaldo, no tiene sentido esperar mucho a un proveedor. */
const PROVIDER_TIMEOUT_MS = 6000;

export type EtaSource = "traffic" | "route" | "estimate";

export interface CorridorDuration {
  durationSeconds: number;
  /** Duración sin tráfico. Igual a `durationSeconds` cuando el proveedor no distingue. */
  freeFlowDurationSeconds: number;
  distanceMeters: number;
  /** Geometría devuelta por el proveedor (vacía en el modo `estimate`). */
  polyline: string;
  source: EtaSource;
}

/** Convierte la duración de Google ("123s") a segundos. */
function parseGoogleDuration(value: unknown): number {
  const match = /^(\d+(?:\.\d+)?)s$/.exec(String(value ?? ""));
  return match ? Number(match[1]) : 0;
}

/**
 * Google Routes API v2. El `FieldMask` es obligatorio y determina el SKU que se factura: se piden
 * únicamente duración, duración estática, distancia y geometría.
 */
async function requestGoogleRoutes(waypoints: LatLngPoint[], apiKey: string): Promise<CorridorDuration> {
  const toWaypoint = (point: LatLngPoint) => ({
    location: { latLng: { latitude: point.latitude, longitude: point.longitude } },
  });

  const body = {
    origin: toWaypoint(waypoints[0]),
    destination: toWaypoint(waypoints[waypoints.length - 1]),
    intermediates: waypoints.slice(1, -1).map(toWaypoint),
    travelMode: "DRIVE",
    routingPreference: "TRAFFIC_AWARE",
    // El bus no puede reordenar sus paradas: los intermedios definen el recorrido obligado.
    optimizeWaypointOrder: false,
    languageCode: "es",
    units: "METRIC",
  };

  const response = await axios.post(GOOGLE_ROUTES_URL, body, {
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask":
        "routes.duration,routes.staticDuration,routes.distanceMeters,routes.polyline.encodedPolyline",
    },
    timeout: PROVIDER_TIMEOUT_MS,
  });

  const route = response.data?.routes?.[0];
  if (!route) {
    throw new Error("Google Routes no devolvió ninguna ruta");
  }

  const durationSeconds = parseGoogleDuration(route.duration);
  if (durationSeconds <= 0) {
    throw new Error("Google Routes devolvió una duración inválida");
  }

  const staticDuration = parseGoogleDuration(route.staticDuration);

  return {
    durationSeconds,
    // Sin `staticDuration` no se puede distinguir tráfico: se iguala para que el factor salga 1.
    freeFlowDurationSeconds: staticDuration > 0 ? staticDuration : durationSeconds,
    distanceMeters: Number(route.distanceMeters || 0),
    polyline: String(route.polyline?.encodedPolyline || ""),
    source: "traffic",
  };
}

/** OSRM sobre los mismos waypoints: respeta el recorrido, pero sin tráfico. */
async function requestOsrmCorridor(waypoints: LatLngPoint[]): Promise<CorridorDuration> {
  const coordinates = waypoints.map((point) => `${point.longitude},${point.latitude}`).join(";");

  const response = await axios.get(`${OSRM_BASE_URL}/route/v1/driving/${coordinates}`, {
    params: {
      alternatives: false,
      overview: "full",
      steps: false,
      geometries: "polyline",
      // Evita giros en U espurios en cada waypoint, que desviarían el trazado de la vía real.
      continue_straight: true,
    },
    timeout: PROVIDER_TIMEOUT_MS,
  });

  const route = response.data?.routes?.[0];
  if (response.data?.code !== "Ok" || !route) {
    throw new Error(`OSRM route error: ${response.data?.code || "UNKNOWN"}`);
  }

  const durationSeconds = Number(route.duration || 0);
  if (durationSeconds <= 0) {
    throw new Error("OSRM devolvió una duración inválida");
  }

  return {
    durationSeconds,
    freeFlowDurationSeconds: durationSeconds,
    distanceMeters: Number(route.distance || 0),
    polyline: String(route.geometry || ""),
    source: "route",
  };
}

/** Estimación geométrica: longitud del corredor ÷ velocidad media. Nunca falla. */
function estimateFromDistance(waypoints: LatLngPoint[]): CorridorDuration {
  const distanceMeters = polylineLengthMeters(waypoints);
  const durationSeconds = Math.max(60, Math.round(distanceMeters / ((FALLBACK_SPEED_KMH * 1000) / 3600)));

  return {
    durationSeconds,
    freeFlowDurationSeconds: durationSeconds,
    distanceMeters: Math.round(distanceMeters),
    polyline: "",
    source: "estimate",
  };
}

export interface ResolveCorridorOptions {
  /** Clave de Google Routes. Vacía o ausente → se salta directo a OSRM. */
  apiKey?: string;
  /** false cuando la cuota diaria está agotada: no se llama a Google. */
  trafficAllowed?: boolean;
}

/**
 * Resuelve la duración del corredor recorriendo la cascada de proveedores.
 * Nunca lanza: en el peor caso devuelve una estimación geométrica.
 */
export async function resolveCorridorDuration(
  waypoints: LatLngPoint[],
  options: ResolveCorridorOptions = {}
): Promise<CorridorDuration> {
  if (waypoints.length < 2) {
    return estimateFromDistance(waypoints);
  }

  const { apiKey, trafficAllowed = true } = options;

  if (apiKey && trafficAllowed) {
    try {
      return await requestGoogleRoutes(waypoints, apiKey);
    } catch (error) {
      logger.warn("Google Routes no disponible, degradando a OSRM", {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  try {
    return await requestOsrmCorridor(waypoints);
  } catch (error) {
    logger.warn("OSRM no disponible, degradando a estimación geométrica", {
      message: error instanceof Error ? error.message : String(error),
    });
  }

  return estimateFromDistance(waypoints);
}
