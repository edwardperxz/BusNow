import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { validateCalculateETARequest } from "../../utils/validators";
import { calculateETAService, getRouteDirectionsService } from "./eta.service";
import { ENFORCE_APP_CHECK, checkRateLimit, resolveRateLimitKey } from "../../utils/rateLimit";

/**
 * Clave del proveedor de tráfico (Google Routes API v2). Vive solo en el servidor: nunca debe
 * exponerse como variable `EXPO_PUBLIC_*`. Sin ella el ETA degrada a OSRM sin tráfico.
 */
const GOOGLE_ROUTES_API_KEY = defineSecret("GOOGLE_ROUTES_API_KEY");

/**
 * El ETA se refresca en vivo mientras el pasajero mira la pantalla, con cadencia adaptativa (hasta
 * 1 petición cada 20 s cuando el bus está cerca). 4/min dejaba fuera a un solo usuario con dos
 * rutas abiertas. El gasto real lo contienen el caché por tramo y el tope diario del proveedor,
 * no este límite, que solo frena abusos.
 */
const ETA_RATE = { maxRequests: 20, windowSeconds: 60 };

const DIRECTIONS_RATE = { maxRequests: 10, windowSeconds: 60 };

export const calculateETA = onCall(
  {
    invoker: "public",
    enforceAppCheck: ENFORCE_APP_CHECK,
    secrets: [GOOGLE_ROUTES_API_KEY],
  },
  async (request) => {
  try {
    await checkRateLimit(resolveRateLimitKey(request), "calculateETA", ETA_RATE);

    const payload = validateCalculateETARequest(request.data);
    const eta = await calculateETAService(payload);

    return {
      ok: true,
      eta,
      calculatedAt: new Date().toISOString(),
    };
  } catch (error) {
    logger.error("calculateETA error", error);

    if (error instanceof HttpsError) {
      throw error;
    }

    throw new HttpsError("internal", "Error calculando ETA");
  }
  }
);

export const getRouteDirections = onCall({ invoker: "public", enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  try {
    await checkRateLimit(resolveRateLimitKey(request), "getRouteDirections", DIRECTIONS_RATE);

    const origin = String(request.data?.origin || "").trim();
    const destination = String(request.data?.destination || "").trim();

    if (!origin || !destination) {
      throw new HttpsError("invalid-argument", "origin y destination son requeridos");
    }

    const route = await getRouteDirectionsService(origin, destination);
    return { ok: true, route };
  } catch (error) {
    logger.error("getRouteDirections error", error);

    if (error instanceof HttpsError) {
      throw error;
    }

    throw new HttpsError("internal", "Error obteniendo direcciones de ruta");
  }
});
