import axios from "axios";
import { HttpsError } from "firebase-functions/v2/https";
import { PlaceDetailsRequest, PlacesAutocompleteRequest, ReversePlaceLookupRequest } from "../../types/places";

const NOMINATIM_BASE_URL = process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org";
const NOMINATIM_USER_AGENT = process.env.NOMINATIM_USER_AGENT || "BusNow/1.0 (+https://github.com/edwardperxz/BusNow)";

// Google Places API (New): solo se usa como último recurso desde el cliente cuando los
// proveedores gratuitos (Geoapify/Nominatim) no devuelven lugares. La API key vive en el
// secreto GOOGLE_PLACES_API_KEY (nunca en el bundle del cliente).
const GOOGLE_PLACES_BASE_URL = "https://places.googleapis.com/v1";
// Prefijo con el que marcamos los place_id de Google para enrutar el detalle a este proveedor.
const GOOGLE_PLACE_ID_PREFIX = "gplace:";
// Rectángulo de Chiriquí para restringir el autocompletado (low = esquina SO, high = esquina NE).
const CHIRIQUI_RECTANGLE = {
  low: { latitude: 7.8, longitude: -83.3 },
  high: { latitude: 8.8, longitude: -81.8 },
};

interface NominatimSearchItem {
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  osm_type?: string;
  osm_id?: number | string;
}

interface NominatimReverseItem extends NominatimSearchItem {
  class?: string;
  type?: string;
}

function parseLocation(location?: string) {
  if (!location) return null;
  const [latRaw, lngRaw] = location.split(",");
  const latitude = Number(latRaw);
  const longitude = Number(lngRaw);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  return { latitude, longitude };
}

function buildViewBox(location: { latitude: number; longitude: number }, radiusMeters: number) {
  const latDelta = radiusMeters / 111320;
  const lonDelta = radiusMeters / (111320 * Math.max(Math.cos((location.latitude * Math.PI) / 180), 0.3));

  const left = location.longitude - lonDelta;
  const right = location.longitude + lonDelta;
  const top = location.latitude + latDelta;
  const bottom = location.latitude - latDelta;

  return `${left},${top},${right},${bottom}`;
}

function toPrediction(item: NominatimSearchItem) {
  const displayName = String(item.display_name || "").trim();
  const name = String(item.name || "").trim();
  const displayParts = displayName.split(",").map((part) => part.trim()).filter(Boolean);

  const mainText = name || displayParts[0] || displayName;
  const secondaryText = displayParts.length > 1 ? displayParts.slice(1).join(", ") : "";

  const lat = Number(item.lat);
  const lon = Number(item.lon);
  const coordPlaceId = Number.isFinite(lat) && Number.isFinite(lon) ? `coord:${lat},${lon}` : "";
  const fallbackPlaceId = `osm:${item.osm_type || "node"}:${String(item.osm_id || "0")}`;

  return {
    place_id: coordPlaceId || fallbackPlaceId,
    description: displayName || mainText,
    structured_formatting: {
      main_text: mainText,
      secondary_text: secondaryText,
    },
  };
}

function toResolvedPlace(item: NominatimSearchItem, fallbackLatitude: number, fallbackLongitude: number) {
  const displayName = String(item.display_name || "").trim();
  const name = String(item.name || "").trim();
  const displayParts = displayName.split(",").map((part) => part.trim()).filter(Boolean);

  const mainText = name || displayParts[0] || displayName || "Ubicación seleccionada";
  const secondaryText = displayParts.length > 1 ? displayParts.slice(1).join(", ") : "";

  const lat = Number(item.lat);
  const lon = Number(item.lon);
  const latitude = Number.isFinite(lat) ? lat : fallbackLatitude;
  const longitude = Number.isFinite(lon) ? lon : fallbackLongitude;
  const coordPlaceId = Number.isFinite(latitude) && Number.isFinite(longitude) ? `coord:${latitude},${longitude}` : "";
  const fallbackPlaceId = `osm:${item.osm_type || "node"}:${String(item.osm_id || "0")}`;

  return {
    place_id: coordPlaceId || fallbackPlaceId,
    description: displayName || mainText,
    structured_formatting: {
      main_text: mainText,
      secondary_text: secondaryText,
    },
    latitude,
    longitude,
  };
}

function isPointOfInterest(item: NominatimReverseItem) {
  const placeClass = String(item.class || "").toLowerCase();

  return [
    "amenity",
    "shop",
    "tourism",
    "leisure",
    "office",
    "healthcare",
    "emergency",
    "craft",
    "historic",
    "sport",
    "military",
    "building",
    "aeroway",
  ].includes(placeClass);
}

export async function placesAutocompleteService(payload: PlacesAutocompleteRequest) {
  const origin = parseLocation(payload.location || "8.4333,-82.4333");
  const radius = Number(payload.radius || 50000);

  const params: Record<string, string | number> = {
    q: payload.query,
    format: "jsonv2",
    addressdetails: 1,
    limit: 8,
    "accept-language": "es",
  };

  if (payload.countryCode) {
    params.countrycodes = String(payload.countryCode).toLowerCase();
  }

  if (origin) {
    params.viewbox = buildViewBox(origin, radius);
    params.bounded = 1;
  }

  const response = await axios.get(`${NOMINATIM_BASE_URL}/search`, {
    params,
    headers: {
      "User-Agent": NOMINATIM_USER_AGENT,
    },
  });

  if (!Array.isArray(response.data)) {
    throw new HttpsError("failed-precondition", "Respuesta inválida en autocomplete");
  }

  return response.data.map((item: NominatimSearchItem) => toPrediction(item));
}

interface GoogleAutocompleteSuggestion {
  placePrediction?: {
    placeId?: string;
    structuredFormat?: {
      mainText?: { text?: string };
      secondaryText?: { text?: string };
    };
    text?: { text?: string };
  };
}

/**
 * Autocompletado con Google Places API (New). Restringido a Chiriquí y a Panamá, en español.
 * Usa `sessionToken` para que el autocompletado + el posterior Place Details se facturen como
 * una sola sesión (la palanca de costo más importante de Google Places).
 */
export async function googlePlacesAutocompleteService(payload: PlacesAutocompleteRequest) {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY || "";
  if (!apiKey) {
    // Sin key configurada, el fallback simplemente no aporta resultados (no rompe la búsqueda).
    return [];
  }

  const origin = parseLocation(payload.location || "8.4333,-82.4333");

  const body: Record<string, unknown> = {
    input: payload.query,
    languageCode: "es",
    includedRegionCodes: [String(payload.countryCode || "pa").toLowerCase()],
    // Restringe duro a Chiriquí: descarta sugerencias fuera de la provincia.
    locationRestriction: { rectangle: CHIRIQUI_RECTANGLE },
  };

  if (payload.sessionToken) {
    body.sessionToken = payload.sessionToken;
  }

  if (origin) {
    body.origin = { latitude: origin.latitude, longitude: origin.longitude };
  }

  const response = await axios.post(`${GOOGLE_PLACES_BASE_URL}/places:autocomplete`, body, {
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
    },
  });

  const suggestions: GoogleAutocompleteSuggestion[] = Array.isArray(response.data?.suggestions)
    ? response.data.suggestions
    : [];

  return suggestions
    .map((suggestion) => suggestion.placePrediction)
    .filter((prediction): prediction is NonNullable<typeof prediction> => Boolean(prediction?.placeId))
    .map((prediction) => {
      const mainText = String(
        prediction.structuredFormat?.mainText?.text || prediction.text?.text || ""
      ).trim();
      const secondaryText = String(prediction.structuredFormat?.secondaryText?.text || "").trim();

      return {
        place_id: `${GOOGLE_PLACE_ID_PREFIX}${prediction.placeId}`,
        description: prediction.text?.text || mainText,
        structured_formatting: {
          main_text: mainText || String(prediction.text?.text || "Lugar"),
          secondary_text: secondaryText,
        },
      };
    });
}

/**
 * Detalle de un lugar de Google (New). Solo pide el field mask mínimo (`location`, nombre y
 * dirección) → SKU "Essentials", el más barato. Cierra la sesión de facturación con el mismo
 * `sessionToken` del autocompletado.
 */
async function googlePlaceDetailsService(placeId: string, sessionToken?: string) {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY || "";
  if (!apiKey) {
    throw new HttpsError("failed-precondition", "Proveedor de lugares no configurado");
  }

  const params: Record<string, string> = { languageCode: "es" };
  if (sessionToken) {
    params.sessionToken = sessionToken;
  }

  const response = await axios.get(`${GOOGLE_PLACES_BASE_URL}/places/${encodeURIComponent(placeId)}`, {
    params,
    headers: {
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "location,displayName,formattedAddress",
    },
  });

  const data = response.data as {
    location?: { latitude?: number; longitude?: number };
    displayName?: { text?: string };
    formattedAddress?: string;
  };

  const lat = Number(data?.location?.latitude);
  const lng = Number(data?.location?.longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new HttpsError("failed-precondition", "No se pudo resolver el lugar de Google");
  }

  return {
    place_id: `${GOOGLE_PLACE_ID_PREFIX}${placeId}`,
    name: String(data?.displayName?.text || "Ubicación seleccionada"),
    formatted_address: String(data?.formattedAddress || `${lat.toFixed(6)}, ${lng.toFixed(6)}`),
    geometry: {
      location: { lat, lng },
    },
  };
}

export async function placeDetailsService(payload: PlaceDetailsRequest) {
  const placeId = String(payload.placeId || "").trim();

  if (placeId.startsWith(GOOGLE_PLACE_ID_PREFIX)) {
    return googlePlaceDetailsService(placeId.slice(GOOGLE_PLACE_ID_PREFIX.length), payload.sessionToken);
  }

  const coordMatch = /^coord:([-\d.]+),([-\d.]+)$/i.exec(placeId);

  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new HttpsError("invalid-argument", "placeId coord inválido");
    }

    return {
      place_id: placeId,
      name: "Ubicación seleccionada",
      formatted_address: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      geometry: {
        location: { lat, lng },
      },
    };
  }

  const osmMatch = /^osm:(node|way|relation):([\d]+)$/i.exec(placeId);
  if (osmMatch) {
    const osmTypeMap: Record<string, string> = {
      node: "N",
      way: "W",
      relation: "R",
    };

    const response = await axios.get(`${NOMINATIM_BASE_URL}/lookup`, {
      params: {
        format: "jsonv2",
        "accept-language": "es",
        osm_ids: `${osmTypeMap[osmMatch[1].toLowerCase()]}${osmMatch[2]}`,
      },
      headers: {
        "User-Agent": NOMINATIM_USER_AGENT,
      },
    });

    const item = Array.isArray(response.data) ? response.data[0] : null;
    const lat = Number(item?.lat);
    const lng = Number(item?.lon);

    if (!item || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new HttpsError("failed-precondition", "No se pudo resolver el lugar solicitado");
    }

    return {
      place_id: placeId,
      name: String(item?.name || "Ubicación seleccionada"),
      formatted_address: String(item?.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`),
      geometry: {
        location: { lat, lng },
      },
    };
  }

  throw new HttpsError("invalid-argument", "placeId no soportado por el proveedor actual");
}

export async function reversePlaceLookupService(payload: ReversePlaceLookupRequest) {
  const latitude = Number(payload.latitude);
  const longitude = Number(payload.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new HttpsError("invalid-argument", "Coordenadas inválidas");
  }

  const response = await axios.get(`${NOMINATIM_BASE_URL}/reverse`, {
    params: {
      format: "jsonv2",
      lat: latitude,
      lon: longitude,
      addressdetails: 1,
      "accept-language": "es",
    },
    headers: {
      "User-Agent": NOMINATIM_USER_AGENT,
    },
  });

  const item = response.data as NominatimReverseItem | undefined;
  if (!item || typeof item !== "object") {
    throw new HttpsError("failed-precondition", "No se pudo resolver la ubicación");
  }

  if (isPointOfInterest(item)) {
    throw new HttpsError(
      "failed-precondition",
      "El punto cae sobre un local o lugar de interés. Elige un área general o busca el lugar en el panel."
    );
  }

  return toResolvedPlace(item, latitude, longitude);
}
