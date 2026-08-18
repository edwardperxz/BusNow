import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import {
  googlePlacesAutocompleteService,
  placeDetailsService,
  placesAutocompleteService,
  reversePlaceLookupService,
} from "./places.service";
import { ENFORCE_APP_CHECK, checkRateLimit, resolveRateLimitKey } from "../../utils/rateLimit";

const PLACES_RATE = { maxRequests: 10, windowSeconds: 60 };

// Secreto con la API key de Google Places. Se adjunta a las funciones que llaman a Google para
// que su valor esté disponible en process.env sin exponerlo en el bundle del cliente.
const GOOGLE_PLACES_API_KEY = defineSecret("GOOGLE_PLACES_API_KEY");

export const placesAutocomplete = onCall({ invoker: "public", enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  try {
    await checkRateLimit(resolveRateLimitKey(request), "placesAutocomplete", PLACES_RATE);

    const query = String(request.data?.query || "").trim();
    if (query.length < 3) {
      return { ok: true, predictions: [] };
    }

    const predictions = await placesAutocompleteService({
      query,
      countryCode: request.data?.countryCode,
      location: request.data?.location,
      radius: request.data?.radius,
    });

    return { ok: true, predictions };
  } catch (error) {
    logger.error("placesAutocomplete error", error);
    if (error instanceof HttpsError) {
      throw error;
    }
    throw new HttpsError("internal", "Error en búsqueda de lugares");
  }
});

// Fallback de último recurso: autocompletado con Google Places (New). El cliente solo lo llama
// cuando la cadena gratuita (caché → Geoapify → Nominatim) no devuelve resultados.
export const googlePlacesAutocomplete = onCall(
  { invoker: "public", enforceAppCheck: ENFORCE_APP_CHECK, secrets: [GOOGLE_PLACES_API_KEY] },
  async (request) => {
    try {
      await checkRateLimit(resolveRateLimitKey(request), "googlePlacesAutocomplete", PLACES_RATE);

      const query = String(request.data?.query || "").trim();
      if (query.length < 3) {
        return { ok: true, predictions: [] };
      }

      const predictions = await googlePlacesAutocompleteService({
        query,
        countryCode: request.data?.countryCode,
        location: request.data?.location,
        radius: request.data?.radius,
        sessionToken: request.data?.sessionToken,
      });

      return { ok: true, predictions };
    } catch (error) {
      logger.error("googlePlacesAutocomplete error", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError("internal", "Error en búsqueda de lugares (Google)");
    }
  }
);

export const placeDetails = onCall(
  { invoker: "public", enforceAppCheck: ENFORCE_APP_CHECK, secrets: [GOOGLE_PLACES_API_KEY] },
  async (request) => {
  try {
    await checkRateLimit(resolveRateLimitKey(request), "placeDetails", PLACES_RATE);

    const placeId = String(request.data?.placeId || "").trim();
    if (!placeId) {
      throw new HttpsError("invalid-argument", "placeId es requerido");
    }

    const result = await placeDetailsService({ placeId, sessionToken: request.data?.sessionToken });
    return { ok: true, result };
  } catch (error) {
    logger.error("placeDetails error", error);
    if (error instanceof HttpsError) {
      throw error;
    }
    throw new HttpsError("internal", "Error obteniendo detalle del lugar");
  }
});

export const reversePlaceLookup = onCall({ invoker: "public", enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  try {
    await checkRateLimit(resolveRateLimitKey(request), "reversePlaceLookup", PLACES_RATE);

    const latitude = Number(request.data?.latitude);
    const longitude = Number(request.data?.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new HttpsError("invalid-argument", "latitude y longitude son requeridos");
    }

    const result = await reversePlaceLookupService({ latitude, longitude });
    return { ok: true, result };
  } catch (error) {
    logger.error("reversePlaceLookup error", error);
    if (error instanceof HttpsError) {
      throw error;
    }
    throw new HttpsError("internal", "Error resolviendo ubicación del mapa");
  }
});
