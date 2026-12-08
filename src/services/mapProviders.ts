import { httpsCallable } from 'firebase/functions';
import { searchStopPredictions } from './supabaseTransport';

import { fn } from './firebaseApp';
import { callCallableWithPolicy } from './callableClient';
import { consumeMapUsage, getMapUsageStatus as getMapUsageStatusService } from './mapUsageService';
import { CachedPlaceRow, getCachedPlaces, normalizeQuery, setCachedPlaces } from './placeSearchCache';
import { RUNTIME_CONFIG } from '../config/runtimeConfig';
import { decodePolyline, encodePolyline } from '../utils/polyline';
import { createSingleFlight, firstMatch, makeSessionCache, SESSION_CACHE_TTL_MS } from '../utils/sessionCache';
import { hasGoodMatch } from './placeMatch';
import { translate } from './i18n';

interface PlacePrediction {
  place_id: string;
  description: string;
  structured_formatting: {
    main_text: string;
    secondary_text: string;
  };
  provider?: 'geoapify' | 'nominatim' | 'cache' | 'google';
}

interface PlaceDetailsResult {
  geometry?: { location?: { lat: number; lng: number } };
  formatted_address?: string;
  name?: string;
}

interface ReversePlaceLookupResult {
  place_id: string;
  description: string;
  structured_formatting: {
    main_text: string;
    secondary_text: string;
  };
  latitude: number;
  longitude: number;
}

interface RouteDirectionsResponse {
  ok?: boolean;
  route?: {
    polyline: string;
    origin: {
      latitude: number;
      longitude: number;
      address: string;
    };
    destination: {
      latitude: number;
      longitude: number;
      address: string;
    };
  };
}

interface CoordinateDirectionsResponse {
  polyline: string;
  origin: {
    latitude: number;
    longitude: number;
    address: string;
  };
  destination: {
    latitude: number;
    longitude: number;
    address: string;
  };
}

interface EtaResponse {
  ok?: boolean;
  eta?: {
    durationSeconds: number;
    durationText: string;
    distanceMeters: number;
    distanceText: string;
    polyline: string;
    startAddress?: string;
    endAddress?: string;
    // Opcionales: solo presentes tras desplegar la Cloud Function actualizada.
    freeFlowDurationSeconds?: number;
    trafficFactor?: number;
    /** Proveedor que resolvió el cálculo; determina la confianza que comunica la UI. */
    source?: 'traffic' | 'route' | 'estimate';
    /** El bus ya rebasó la parada: no hay tiempo de llegada que mostrar. */
    busPassed?: boolean;
    /** Instante del cálculo en el servidor; ancla de la cuenta atrás del cliente. */
    calculatedAtMs?: number;
  };
  usageBlocked?: boolean;
  usageStatus?: {
    allowed: boolean;
    remaining: number;
    usageCount: number;
    limit: number;
    isGuest: boolean;
    message: string;
  };
}

// Geocoding (autocompletar, detalle y reverse) usa OpenStreetMap directo: sin API key ni
// dependencia de Firebase Callables, evitando errores como `permission-denied` con invitados.
// Solo direcciones de rutas y ETA siguen usando Cloud Functions.
const getRouteDirectionsFn = httpsCallable(fn, 'getRouteDirections');
const calculateEtaFn = httpsCallable(fn, 'calculateETA');
// Google Places (New) va SIEMPRE por Cloud Functions: la API key es un secreto de servidor y así
// se aplica el rate limit. Solo se usa como último recurso cuando lo gratuito no devuelve nada.
const googlePlacesAutocompleteFn = httpsCallable(fn, 'googlePlacesAutocomplete');
const placeDetailsFn = httpsCallable(fn, 'placeDetails');

// Session token de Google: agrupa todas las pulsaciones del autocompletado + el detalle final en
// una sola sesión de facturación (la palanca de costo #1). Se genera al primer uso de Google y se
// descarta tras resolver el detalle; el siguiente autocompletado abre una sesión nueva.
let googleSessionToken: string | null = null;

function generateSessionToken(): string {
  const globalCrypto = (globalThis as unknown as { crypto?: { randomUUID?: () => string } })?.crypto;
  if (globalCrypto && typeof globalCrypto.randomUUID === 'function') {
    return globalCrypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function getGoogleSessionToken(): string {
  if (!googleSessionToken) {
    googleSessionToken = generateSessionToken();
  }
  return googleSessionToken;
}

function clearGoogleSessionToken(): void {
  googleSessionToken = null;
}

const NOMINATIM_BASE_URL = process.env.EXPO_PUBLIC_NOMINATIM_BASE_URL || 'https://nominatim.openstreetmap.org';
const NOMINATIM_USER_AGENT = 'BusNow/1.0 (+https://github.com/edwardperxz/BusNow)';
const NOMINATIM_COUNTRYCODES = process.env.EXPO_PUBLIC_NOMINATIM_COUNTRYCODES || 'pa';
const OSRM_BASE_URL = 'https://router.project-osrm.org';
// El servidor de demostración de OSRM solo tiene datos de carro e ignora el perfil de la URL: las
// caminatas van al servidor peatonal de OpenStreetMap (uso moderado, sin clave).
const OSRM_FOOT_BASE_URL = 'https://routing.openstreetmap.de/routed-foot';
const osrmBaseUrl = (profile: 'driving' | 'foot') => (profile === 'foot' ? OSRM_FOOT_BASE_URL : OSRM_BASE_URL);
const GEOAPIFY_BASE_URL = process.env.EXPO_PUBLIC_GEOAPIFY_BASE_URL || 'https://api.geoapify.com';
const GEOAPIFY_API_KEY = process.env.EXPO_PUBLIC_GEOAPIFY_API_KEY || '';

// Límites de Chiriquí, Panamá: usados para restringir búsquedas de lugares.
// Formato Nominatim viewbox: "left,top,right,bottom" → "lng,lat,lng,lat"
const CHIRIQUI_VIEWBOX = '-83.3,8.8,-81.8,7.8';
// Formato Geoapify rect: "minLon,minLat,maxLon,maxLat"
const CHIRIQUI_RECT = '-83.3,7.8,-81.8,8.8';

/** Verifica si un punto cae dentro de los límites de Chiriquí. */
function isInChiriqui(latitude: number, longitude: number): boolean {
  return (
    latitude >= 7.8 &&
    latitude <= 8.8 &&
    longitude >= -83.3 &&
    longitude <= -81.8
  );
}

function parseLocation(location?: string) {
  if (!location) return null;
  const [latRaw, lngRaw] = location.split(',');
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

function toPrediction(item: {
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  osm_type?: string;
  osm_id?: number | string;
}) {
  const displayName = String(item.display_name || '').trim();
  const name = String(item.name || '').trim();
  const displayParts = displayName.split(',').map((part) => part.trim()).filter(Boolean);

  const mainText = name || displayParts[0] || displayName;
  const secondaryText = displayParts.length > 1 ? displayParts.slice(1).join(', ') : '';

  const lat = Number(item.lat);
  const lon = Number(item.lon);
  const coordPlaceId = Number.isFinite(lat) && Number.isFinite(lon) ? `coord:${lat},${lon}` : '';
  const fallbackPlaceId = `osm:${item.osm_type || 'node'}:${String(item.osm_id || '0')}`;

  return {
    place_id: coordPlaceId || fallbackPlaceId,
    description: displayName || mainText,
    structured_formatting: {
      main_text: mainText,
      secondary_text: secondaryText,
    },
    latitude: Number.isFinite(lat) ? lat : 0,
    longitude: Number.isFinite(lon) ? lon : 0,
  };
}

async function fetchJson(url: string, timeoutMs?: number) {
  const headers: Record<string, string> = {};
  // En React Native `window` existe, así que no servía para distinguir el navegador: el móvil no
  // mandaba User-Agent y Nominatim lo rechazaba. En web el navegador pone el suyo.
  if (typeof document === 'undefined') {
    headers['User-Agent'] = NOMINATIM_USER_AGENT;
  }

  const controller = timeoutMs ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;

  try {
    const response = await fetch(url, {
      headers,
      signal: controller?.signal,
    });

    if (!response.ok) {
      throw new Error(translate('system.searchFailed'));
    }

    return await response.json();
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

function toGeoapifyPrediction(item: {
  formatted?: string;
  name?: string;
  address_line1?: string;
  address_line2?: string;
  lat?: number;
  lon?: number;
}): PlacePrediction | null {
  const lat = Number(item.lat);
  const lon = Number(item.lon);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }

  const mainText = String(item.name || item.address_line1 || item.formatted || translate('system.place')).trim();
  const secondaryText = String(
    item.address_line2 || (item.formatted && item.formatted !== mainText ? item.formatted : '')
  ).trim();

  return {
    place_id: `coord:${lat},${lon}`,
    description: String(item.formatted || mainText),
    structured_formatting: {
      main_text: mainText,
      secondary_text: secondaryText,
    },
    provider: 'geoapify',
  };
}

function toCacheRow(item: PlacePrediction): CachedPlaceRow | null {
  const coordMatch = /^coord:([-\d.]+),([-\d.]+)$/i.exec(item.place_id);
  if (!coordMatch) {
    return null;
  }

  const lat = Number(coordMatch[1]);
  const lng = Number(coordMatch[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  return {
    place_id_external: item.place_id,
    display_name: item.description,
    lat,
    lng,
    type: null,
    provider: item.provider || 'nominatim',
  };
}

function fromCacheRow(row: CachedPlaceRow): PlacePrediction {
  const parts = row.display_name.split(',').map((part) => part.trim()).filter(Boolean);
  return {
    place_id: row.place_id_external,
    description: row.display_name,
    structured_formatting: {
      main_text: parts[0] || row.display_name,
      secondary_text: parts.length > 1 ? parts.slice(1).join(', ') : '',
    },
    provider: 'cache',
  };
}

async function searchPlacesGeoapify(params: {
  query: string;
  countryCode: string;
  location: string;
  radius: number;
}): Promise<PlacePrediction[]> {
  if (!GEOAPIFY_API_KEY) {
    return [];
  }

  const origin = parseLocation(params.location || '8.4333,-82.4333');
  const queryParams = new URLSearchParams({
    text: params.query,
    format: 'json',
    limit: '8',
    lang: 'es',
    apiKey: GEOAPIFY_API_KEY,
  });

  // Geoapify separa los filtros con '|': con coma respondía 400 y nunca devolvía nada.
  queryParams.set('filter', `countrycode:${(params.countryCode || NOMINATIM_COUNTRYCODES).toLowerCase()}|rect:${CHIRIQUI_RECT}`);

  if (origin) {
    queryParams.set('bias', `proximity:${origin.longitude},${origin.latitude}`);
  }

  const data = await fetchJson(
    `${GEOAPIFY_BASE_URL}/v1/geocode/autocomplete?${queryParams.toString()}`,
    RUNTIME_CONFIG.places.geoapifyTimeoutMs
  ) as {
    results?: Array<{
      formatted?: string;
      name?: string;
      address_line1?: string;
      address_line2?: string;
      lat?: number;
      lon?: number;
    }>;
  };

  const results = Array.isArray(data?.results) ? data.results : [];
  return results
    .filter((item) => {
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      return Number.isFinite(lat) && Number.isFinite(lon) && isInChiriqui(lat, lon);
    })
    .map((item) => toGeoapifyPrediction(item))
    .filter((item): item is PlacePrediction => item !== null);
}

async function fetchRouteBetweenCoordinatesDirect(params: {
  origin: { latitude: number; longitude: number };
  destination: { latitude: number; longitude: number };
  profile?: 'driving' | 'foot';
}): Promise<CoordinateDirectionsResponse> {
  const profile = params.profile ?? 'driving';
  const coordinates = `${params.origin.longitude},${params.origin.latitude};${params.destination.longitude},${params.destination.latitude}`;
  const queryParams = new URLSearchParams({
    alternatives: 'false',
    overview: 'full',
    steps: 'true',
    geometries: 'polyline',
  });

  const data = await fetchJson(`${osrmBaseUrl(profile)}/route/v1/${profile}/${coordinates}?${queryParams.toString()}`) as {
    code?: string;
    routes?: Array<{ geometry?: string }>;
  };

  const polyline = String(data?.routes?.[0]?.geometry || '');
  if (data?.code !== 'Ok' || !polyline) {
    throw new Error(translate('system.drawRouteFailed'));
  }

  return {
    polyline,
    origin: {
      latitude: params.origin.latitude,
      longitude: params.origin.longitude,
      address: `${params.origin.latitude.toFixed(6)}, ${params.origin.longitude.toFixed(6)}`,
    },
    destination: {
      latitude: params.destination.latitude,
      longitude: params.destination.longitude,
      address: `${params.destination.latitude.toFixed(6)}, ${params.destination.longitude.toFixed(6)}`,
    },
  };
}

async function searchPlacesDirect(params: {
  query: string;
  countryCode: string;
  location: string;
  radius: number;
}): Promise<PlacePrediction[]> {
  const origin = parseLocation(params.location || '8.4333,-82.4333');
  const queryParams = new URLSearchParams({
    q: params.query,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '8',
    'accept-language': 'es',
  });

  queryParams.set('countrycodes', (params.countryCode || NOMINATIM_COUNTRYCODES).toLowerCase());

  // Viewbox fijo de Chiriquí con bounded=1: filtro duro que descarta resultados fuera de la provincia.
  queryParams.set('viewbox', CHIRIQUI_VIEWBOX);
  queryParams.set('bounded', '1');

  const data = await fetchJson(
    `${NOMINATIM_BASE_URL}/search?${queryParams.toString()}`,
    RUNTIME_CONFIG.places.nominatimTimeoutMs
  );
  return Array.isArray(data)
    ? data
        .filter((item) => {
          const lat = Number(item.lat);
          const lon = Number(item.lon);
          return Number.isFinite(lat) && Number.isFinite(lon) && isInChiriqui(lat, lon);
        })
        .map((item) => ({ ...toPrediction(item), provider: 'nominatim' as const }))
    : [];
}

async function searchPlacesGoogle(params: {
  query: string;
  countryCode: string;
  location: string;
  radius: number;
}): Promise<PlacePrediction[]> {
  const response = await callCallableWithPolicy<
    { query: string; countryCode: string; location: string; radius: number; sessionToken: string },
    { ok?: boolean; predictions?: PlacePrediction[] }
  >(
    googlePlacesAutocompleteFn,
    { ...params, sessionToken: getGoogleSessionToken() },
    translate('system.placeSearchFailed')
  );

  const predictions = Array.isArray(response?.predictions) ? response.predictions : [];
  return predictions.map((prediction) => ({ ...prediction, provider: 'google' as const }));
}

async function fetchGooglePlaceDetails(placeId: string): Promise<PlaceDetailsResult | null> {
  try {
    const response = await callCallableWithPolicy<
      { placeId: string; sessionToken?: string },
      { ok?: boolean; result?: PlaceDetailsResult }
    >(
      placeDetailsFn,
      { placeId, sessionToken: googleSessionToken ?? undefined },
      translate('system.placeDetailFailed')
    );
    return response?.result ?? null;
  } finally {
    // La sesión de Google se cierra al resolver el detalle: cierra la facturación por sesión.
    clearGoogleSessionToken();
  }
}

async function fetchPlaceDetailsDirect(placeId: string): Promise<PlaceDetailsResult | null> {
  const coordMatch = /^coord:([-\d.]+),([-\d.]+)$/i.exec(placeId);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }

    return {
      name: translate('system.selectedLocation'),
      formatted_address: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      geometry: { location: { lat, lng } },
    };
  }

  const osmMatch = /^osm:(node|way|relation):([\d]+)$/i.exec(placeId);
  if (!osmMatch) {
    return null;
  }

  const osmTypeMap: Record<string, string> = {
    node: 'N',
    way: 'W',
    relation: 'R',
  };

  const queryParams = new URLSearchParams({
    format: 'jsonv2',
    'accept-language': 'es',
    osm_ids: `${osmTypeMap[osmMatch[1].toLowerCase()]}${osmMatch[2]}`,
  });

  const data = await fetchJson(`${NOMINATIM_BASE_URL}/lookup?${queryParams.toString()}`, RUNTIME_CONFIG.places.nominatimTimeoutMs);
  const item = Array.isArray(data) ? data[0] : null;
  const lat = Number(item?.lat);
  const lng = Number(item?.lon);

  if (!item || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  return {
    name: String(item?.name || translate('system.selectedLocation')),
    formatted_address: String(item?.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`),
    geometry: { location: { lat, lng } },
  };
}

async function reversePlaceLookupDirect(params: {
  latitude: number;
  longitude: number;
}): Promise<ReversePlaceLookupResult | null> {
  const queryParams = new URLSearchParams({
    format: 'jsonv2',
    lat: String(params.latitude),
    lon: String(params.longitude),
    addressdetails: '1',
    'accept-language': 'es',
  });

  const data = await fetchJson(`${NOMINATIM_BASE_URL}/reverse?${queryParams.toString()}`);
  if (!data || typeof data !== 'object') {
    return null;
  }

  const item = data as {
    display_name?: string;
    name?: string;
    lat?: string;
    lon?: string;
    osm_type?: string;
    osm_id?: number | string;
  };

  const lat = Number(item.lat);
  const lon = Number(item.lon);

  return {
    place_id: Number.isFinite(lat) && Number.isFinite(lon) ? `coord:${lat},${lon}` : `osm:${item.osm_type || 'node'}:${String(item.osm_id || '0')}`,
    description: String(item.display_name || item.name || translate('system.selectedLocation')),
    structured_formatting: {
      main_text: String(item.name || item.display_name || translate('system.selectedLocation')),
      secondary_text: String(item.display_name || '').replace(String(item.name || ''), '').replace(/^,\s*/, ''),
    },
    latitude: Number.isFinite(lat) ? lat : params.latitude,
    longitude: Number.isFinite(lon) ? lon : params.longitude,
  };
}

// Caché en memoria (por sesión) del autocompletado, keyed por query normalizada. Es la palanca #1
// de velocidad y costo aquí: repetir una búsqueda ya hecha en la sesión (o cuando el debounce
// dispara la misma query dos veces) devuelve al instante, sin tocar Supabase ni los proveedores.
// TTL corto para resultados vacíos (caché negativa): evita reintentar los 3 proveedores en cada
// tecla mientras el usuario escribe un término que no existe, sin quedarse "pegado" si luego sí aparece.
const PLACES_SEARCH_TTL_MS = SESSION_CACHE_TTL_MS;
const PLACES_SEARCH_EMPTY_TTL_MS = 60 * 1000;
const placesSearchCache = makeSessionCache<PlacePrediction[]>();
// Dedup de peticiones en vuelo: si dos búsquedas de la misma query se solapan, comparten la misma
// promesa en vez de golpear la red dos veces (los proveedores gratuitos tienen rate limits).
const placesSearchSingleFlight = createSingleFlight();

type PlacesQueryParams = { query: string; countryCode: string; location: string; radius: number };

// Geoapify con manejo de error incluido: en éxito no vacío cachea y devuelve; en fallo/vacío
// devuelve [] (nunca lanza), para poder correrlo dentro de una carrera sin romperla.
async function runGeoapifyStep(params: PlacesQueryParams, normalizedQuery: string): Promise<PlacePrediction[]> {
  try {
    const results = await searchPlacesGeoapify(params);
    if (results.length > 0) {
      const cacheRows = results.map(toCacheRow).filter((row): row is CachedPlaceRow => row !== null);
      void setCachedPlaces(normalizedQuery, params.query, 'geoapify', cacheRows);
    }
    return results;
  } catch (error) {
    console.warn('Geoapify search failed, falling back to Nominatim:', error);
    return [];
  }
}

// Lectura del caché de Supabase con el mismo contrato que los proveedores: en acierto devuelve las
// predicciones; en miss/vacío/error devuelve [] (nunca lanza), para correrlo dentro de la carrera.
async function runCacheStep(normalizedQuery: string): Promise<PlacePrediction[]> {
  try {
    const cached = await getCachedPlaces(normalizedQuery);
    return cached && cached.length > 0 ? cached.map(fromCacheRow) : [];
  } catch (error) {
    console.warn('Place cache read failed:', error);
    return [];
  }
}

// Nominatim con manejo de error incluido (mismo contrato que runGeoapifyStep).
async function runNominatimStep(params: PlacesQueryParams, normalizedQuery: string): Promise<PlacePrediction[]> {
  try {
    const results = await searchPlacesDirect(params);
    if (results.length > 0) {
      const cacheRows = results.map(toCacheRow).filter((row): row is CachedPlaceRow => row !== null);
      void setCachedPlaces(normalizedQuery, params.query, 'nominatim', cacheRows);
    }
    return results;
  } catch (error) {
    console.error('Error fetching places from Nominatim:', error);
    return [];
  }
}

// Resuelve el autocompletado (Supabase cache → Geoapify + Nominatim EN PARALELO → Google cuando
// ninguno acierta). Sin caché en memoria: eso lo envuelve `searchPlaces`.
async function fetchPlacesFromProviders(
  params: PlacesQueryParams,
  normalizedQuery: string
): Promise<PlacePrediction[]> {
  // Caché de Supabase, Geoapify y Nominatim corren EN PARALELO desde el inicio y "el primero con
  // resultados gana" (`firstMatch`). El caché suele responder en <300 ms, así que normalmente gana
  // la carrera y devolvemos sin esperar a los proveedores; pero si el caché está lento (antes
  // bloqueaba hasta 2.5 s de forma secuencial) los proveedores ya vienen en camino y no se pierde
  // tiempo. Si ninguno tiene el lugar, todos resuelven dentro de su timeout corto y se pasa a Google.
  const racers: Array<Promise<PlacePrediction[]>> = [
    runCacheStep(normalizedQuery),
    runNominatimStep(params, normalizedQuery),
  ];
  if (GEOAPIFY_API_KEY) {
    racers.unshift(runGeoapifyStep(params, normalizedQuery));
  }

  // Gana el primer proveedor que acierte; que uno devuelva "algo parecido" ya no basta.
  const isGood = (results: PlacePrediction[]) => results.length > 0 && hasGoodMatch(params.query, results);
  const goodResults = await firstMatch(racers, isGood, [] as PlacePrediction[]);

  if (goodResults.length > 0) {
    return goodResults;
  }

  // Ninguno acertó (ya han respondido todos): se guarda lo que haya como respaldo.
  const providerResults = (await Promise.all(racers)).find((results) => results.length > 0) ?? [];

  // Una parada propia con ese nombre ya resuelve la búsqueda sin gastar cuota de Google.
  if (hasGoodMatch(params.query, await searchStopPredictions(params.query).catch(() => []))) {
    return providerResults;
  }

  // Google Places (New), para lugares de nicho. Va por Cloud Functions (key secreta) y está topado
  // por cuota diaria; si falla o se agota, quedan los resultados gratuitos.
  // No se cachea aquí: el detalle de Google exige el mismo sessionToken y se resuelve al seleccionar.
  try {
    const googleResults = await searchPlacesGoogle(params);
    if (googleResults.length > 0) {
      return [...googleResults, ...providerResults];
    }
  } catch (error) {
    console.warn('Google Places fallback failed:', error);
  }

  return providerResults;
}

/** Destinos sugeridos: primero las paradas propias que coinciden y después los lugares del mapa. */
export async function searchPlaces(params: PlacesQueryParams): Promise<PlacePrediction[]> {
  // Sin datos de transporte (o sin conexión) el buscador de lugares sigue funcionando.
  const [stops, places] = await Promise.all([
    searchStopPredictions(params.query).catch(() => []),
    searchExternalPlaces(params),
  ]);
  return [...stops, ...places];
}

async function searchExternalPlaces(params: PlacesQueryParams): Promise<PlacePrediction[]> {
  const normalizedQuery = normalizeQuery(params.query);
  if (!normalizedQuery) {
    return [];
  }

  // 1) Caché en memoria: respuesta instantánea a búsquedas repetidas en la sesión.
  const memoized = placesSearchCache.get(normalizedQuery);
  if (memoized !== undefined) {
    return memoized;
  }

  // 2) Dedup en vuelo + resolución por proveedores. Los resultados de Google no se memorizan: su
  // detalle exige el mismo sessionToken de la sesión de autocompletado y debe resolverse al seleccionar.
  return placesSearchSingleFlight(normalizedQuery, async () => {
    const results = await fetchPlacesFromProviders(params, normalizedQuery);
    const isGoogle = results.some((result) => result.provider === 'google');
    if (!isGoogle) {
      placesSearchCache.set(
        normalizedQuery,
        results,
        results.length > 0 ? PLACES_SEARCH_TTL_MS : PLACES_SEARCH_EMPTY_TTL_MS
      );
    }
    return results;
  });
}

// Cachés en memoria (por sesión) para respuestas estables de geocoding/direcciones. Evitan
// repegar a Nominatim/OSRM ante el mismo lugar o las mismas coordenadas mientras se usa la app.
// El helper vive en utils/sessionCache para poder validarlo con tests unitarios.

// ~5 decimales ≈ 1 m: suficiente para deduplicar peticiones repetidas sin perder precisión.
const roundCoord = (n: number) => n.toFixed(5);

const placeDetailsCache = makeSessionCache<PlaceDetailsResult>();
const reverseLookupCache = makeSessionCache<ReversePlaceLookupResult>();
const roadDirectionsCache = makeSessionCache<CoordinateDirectionsResponse>();
const waypointsPolylineCache = makeSessionCache<{ polyline: string }>();

export async function getPlaceDetails(placeId: string): Promise<PlaceDetailsResult | null> {
  const cached = placeDetailsCache.get(placeId);
  if (cached !== undefined) return cached;
  const result = placeId.startsWith('gplace:')
    ? await fetchGooglePlaceDetails(placeId)
    : await fetchPlaceDetailsDirect(placeId);
  if (result) placeDetailsCache.set(placeId, result);
  return result;
}

export async function reversePlaceLookup(params: {
  latitude: number;
  longitude: number;
}): Promise<ReversePlaceLookupResult | null> {
  const key = `${roundCoord(params.latitude)},${roundCoord(params.longitude)}`;
  const cached = reverseLookupCache.get(key);
  if (cached !== undefined) return cached;
  const result = await reversePlaceLookupDirect(params);
  if (result) reverseLookupCache.set(key, result);
  return result;
}

export async function getRouteDirections(params: {
  origin: string;
  destination: string;
}): Promise<RouteDirectionsResponse> {
  return callCallableWithPolicy<typeof params, RouteDirectionsResponse>(
    getRouteDirectionsFn,
    params,
    translate('system.directionsFailed')
  );
}

export async function getRoadDirections(params: {
  origin: { latitude: number; longitude: number };
  destination: { latitude: number; longitude: number };
  profile?: 'driving' | 'foot';
}): Promise<CoordinateDirectionsResponse> {
  // Trazado directo con OSRM (servicio público OSM, sin API key). Cacheado por sesión:
  // la geometría por carretera entre dos puntos es estable, no hace falta repedirla.
  const profile = params.profile ?? 'driving';
  const key = `${profile}:${roundCoord(params.origin.latitude)},${roundCoord(params.origin.longitude)}->${roundCoord(params.destination.latitude)},${roundCoord(params.destination.longitude)}`;
  const cached = roadDirectionsCache.get(key);
  if (cached) return cached;
  const result = await fetchRouteBetweenCoordinatesDirect(params);
  roadDirectionsCache.set(key, result);
  return result;
}

// Pide a OSRM la geometría por carretera de un tramo (2..N waypoints) sin descartar ninguno.
async function fetchOsrmLegPolyline(
  profile: 'driving' | 'foot',
  waypoints: Array<{ latitude: number; longitude: number }>
): Promise<string> {
  const coordinates = waypoints.map((point) => `${point.longitude},${point.latitude}`).join(';');
  const queryParams = new URLSearchParams({
    alternatives: 'false',
    overview: 'full',
    steps: 'false',
    geometries: 'polyline',
    // Evita giros en U espurios en cada parada intermedia, que son la causa más común
    // de que el trazado se salga de la vía que realmente sigue el bus.
    continue_straight: 'true',
  });

  const data = (await fetchJson(`${osrmBaseUrl(profile)}/route/v1/${profile}/${coordinates}?${queryParams.toString()}`)) as {
    code?: string;
    routes?: Array<{ geometry?: string }>;
  };

  const polyline = String(data?.routes?.[0]?.geometry || '');
  if (data?.code !== 'Ok' || !polyline) {
    throw new Error(translate('system.drawRouteFailed'));
  }
  return polyline;
}

/**
 * Traza una ruta que sigue las carreteras pasando por múltiples paradas en orden.
 * Devuelve la geometría (polyline codificada) del recorrido real, no líneas rectas.
 *
 * Importante: NO se descartan paradas. Cuantas más paradas se envían como waypoints,
 * más se ciñe OSRM al recorrido real; muestrear/decimar las paradas hacía que OSRM
 * tomara atajos por otras vías y el trazado se desviara. Como el OSRM público limita
 * la longitud de la URL, dividimos en tramos que comparten la parada de unión y
 * concatenamos las geometrías resultantes.
 */
export async function getRoadDirectionsThroughWaypoints(params: {
  waypoints: Array<{ latitude: number; longitude: number }>;
  profile?: 'driving' | 'foot';
}): Promise<{ polyline: string }> {
  const profile = params.profile ?? 'driving';
  const validWaypoints = params.waypoints.filter(
    (point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
  );

  if (validWaypoints.length < 2) {
    throw new Error(translate('system.twoPointsNeeded'));
  }

  // Cacheado por sesión: el mismo conjunto de paradas produce siempre la misma geometría.
  const cacheKey = `${profile}:${validWaypoints
    .map((point) => `${roundCoord(point.latitude)},${roundCoord(point.longitude)}`)
    .join('|')}`;
  const cachedPolyline = waypointsPolylineCache.get(cacheKey);
  if (cachedPolyline) return cachedPolyline;

  // Waypoints por petición al OSRM público (margen holgado frente al límite de URL).
  const MAX_WAYPOINTS_PER_LEG = 24;

  // Camino corto: cabe en una sola petición.
  if (validWaypoints.length <= MAX_WAYPOINTS_PER_LEG) {
    const shortResult = { polyline: await fetchOsrmLegPolyline(profile, validWaypoints) };
    waypointsPolylineCache.set(cacheKey, shortResult);
    return shortResult;
  }

  // Camino largo: dividir en tramos con una parada de solapamiento para que empalmen sin huecos.
  const merged: { latitude: number; longitude: number }[] = [];
  for (let start = 0; start < validWaypoints.length - 1; start += MAX_WAYPOINTS_PER_LEG - 1) {
    const end = Math.min(start + MAX_WAYPOINTS_PER_LEG, validWaypoints.length);
    const legWaypoints = validWaypoints.slice(start, end);
    if (legWaypoints.length < 2) {
      break;
    }

    const legPolyline = await fetchOsrmLegPolyline(profile, legWaypoints);
    const legPoints = decodePolyline(legPolyline);
    // Descartar el primer punto de los tramos siguientes para no duplicar la parada de unión.
    const pointsToAppend = merged.length === 0 ? legPoints : legPoints.slice(1);
    merged.push(...pointsToAppend);
  }

  if (merged.length < 2) {
    throw new Error('OSRM route error: EMPTY');
  }

  const mergedResult = { polyline: encodePolyline(merged) };
  waypointsPolylineCache.set(cacheKey, mergedResult);
  return mergedResult;
}

export async function calculateEta(params: {
  busLocation: { latitude: number; longitude: number };
  stopLocation: { latitude: number; longitude: number };
  /**
   * Trazado de la ruta activa (Google Encoded Polyline). Con él, el servidor calcula el tiempo
   * sobre el recorrido que el bus está OBLIGADO a seguir en lugar de rutear libremente.
   */
  routePolyline?: string;
  /** Paradas de la ruta entre el bus y la parada de abordaje (tiempo de detención). */
  stopsAheadCount?: number;
  routeId?: string;
  userKey?: string | null;
  isGuest?: boolean;
  /**
   * Cuando la capa de UI ya descuenta la consulta de prueba por acción del usuario
   * (p. ej. ETAPanel consume una prueba al seleccionar/reintentar una ruta), este flag
   * evita que el consumo también ocurra aquí y se cuente doble por las actualizaciones
   * en vivo del bus.
   */
  skipUsageConsumption?: boolean;
}): Promise<EtaResponse> {
  // El cupo de prueba (20 consultas) solo aplica a invitados. Los usuarios registrados
  // tienen acceso ilimitado, así que no se consume ni se comprueba su uso.
  if (params.isGuest && !params.skipUsageConsumption) {
    const guestUsage = await consumeMapUsage({
      eventType: 'eta',
      userKey: params.userKey,
      isGuest: true,
    });

    if (!guestUsage.allowed) {
      return {
        ok: false,
        eta: undefined,
        usageBlocked: true,
        usageStatus: guestUsage,
      } as EtaResponse & { usageBlocked: boolean; usageStatus: typeof guestUsage };
    }
  }

  // El refresh de token se delega a `callableClient`, que solo lo fuerza ante
  // `functions/unauthenticated`. Refrescarlo aquí en cada llamada era una petición
  // de red redundante (el SDK ya rota el token cuando expira).
  return callCallableWithPolicy<typeof params, EtaResponse>(
    calculateEtaFn,
    params,
    translate('system.etaFailed')
  );
}

export async function getMapUsageStatus(params: {
  userKey?: string | null;
  isGuest?: boolean;
  eventType?: 'eta' | 'route';
}) {
  return getMapUsageStatusService({
    eventType: params.eventType ?? 'eta',
    userKey: params.userKey,
    isGuest: params.isGuest,
  });
}
