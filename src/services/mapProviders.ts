import { httpsCallable } from 'firebase/functions';

import { auth, fn } from './firebaseApp';
import { callCallableWithPolicy } from './callableClient';
import { consumeMapUsage, getMapUsageStatus as getMapUsageStatusService } from './mapUsageService';

interface PlacePrediction {
  place_id: string;
  description: string;
  structured_formatting: {
    main_text: string;
    secondary_text: string;
  };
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

const placesAutocompleteFn = httpsCallable(fn, 'placesAutocomplete');
const placeDetailsFn = httpsCallable(fn, 'placeDetails');
const reversePlaceLookupFn = httpsCallable(fn, 'reversePlaceLookup');
const getRouteDirectionsFn = httpsCallable(fn, 'getRouteDirections');
const calculateEtaFn = httpsCallable(fn, 'calculateETA');

const NOMINATIM_BASE_URL = 'https://nominatim.openstreetmap.org';
const NOMINATIM_USER_AGENT = 'BusNow/1.0 (+https://github.com/edwardperxz/BusNow)';
const OSRM_BASE_URL = 'https://router.project-osrm.org';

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

async function fetchJson(url: string) {
  const headers: Record<string, string> = {};
  if (typeof window === 'undefined') {
    headers['User-Agent'] = NOMINATIM_USER_AGENT;
  }

  const response = await fetch(url, {
    headers,
  });

  if (!response.ok) {
    throw new Error(`Nominatim respondió ${response.status}`);
  }

  return response.json();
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

  const data = await fetchJson(`${OSRM_BASE_URL}/route/v1/${profile}/${coordinates}?${queryParams.toString()}`) as {
    code?: string;
    routes?: Array<{ geometry?: string }>;
  };

  const polyline = String(data?.routes?.[0]?.geometry || '');
  if (data?.code !== 'Ok' || !polyline) {
    throw new Error(`OSRM route error: ${data?.code || 'UNKNOWN'}`);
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

  if (params.countryCode) {
    queryParams.set('countrycodes', params.countryCode.toLowerCase());
  }

  if (origin) {
    queryParams.set('viewbox', buildViewBox(origin, Number(params.radius || 50000)));
    queryParams.set('bounded', '1');
  }

  const data = await fetchJson(`${NOMINATIM_BASE_URL}/search?${queryParams.toString()}`);
  return Array.isArray(data) ? data.map((item) => toPrediction(item)) : [];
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
      name: 'Ubicación seleccionada',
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

  const data = await fetchJson(`${NOMINATIM_BASE_URL}/lookup?${queryParams.toString()}`);
  const item = Array.isArray(data) ? data[0] : null;
  const lat = Number(item?.lat);
  const lng = Number(item?.lon);

  if (!item || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  return {
    name: String(item?.name || 'Ubicación seleccionada'),
    formatted_address: String(item?.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`),
    geometry: { location: { lat, lng } },
  };
}

function isBackendUnavailable(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  return code === 'functions/unavailable' || code === 'client/timeout';
}

export async function searchPlaces(params: {
  query: string;
  countryCode: string;
  location: string;
  radius: number;
}): Promise<PlacePrediction[]> {
  try {
    const data = await callCallableWithPolicy<typeof params, { ok?: boolean; predictions?: PlacePrediction[] }>(
      placesAutocompleteFn,
      params,
      'Error consultando lugares'
    );
    return data?.ok && Array.isArray(data.predictions) ? data.predictions : [];
  } catch (error) {
    if (!isBackendUnavailable(error)) {
      throw error;
    }

    return searchPlacesDirect(params);
  }
}

export async function getPlaceDetails(placeId: string): Promise<PlaceDetailsResult | null> {
  try {
    const data = await callCallableWithPolicy<{ placeId: string }, { ok?: boolean; result?: PlaceDetailsResult }>(
      placeDetailsFn,
      { placeId },
      'Error obteniendo detalle del lugar'
    );
    return data?.ok && data.result ? data.result : null;
  } catch (error) {
    if (!isBackendUnavailable(error)) {
      throw error;
    }

    return fetchPlaceDetailsDirect(placeId);
  }
}

export async function reversePlaceLookup(params: {
  latitude: number;
  longitude: number;
}): Promise<ReversePlaceLookupResult | null> {
  try {
    const data = await callCallableWithPolicy<
      typeof params,
      { ok?: boolean; result?: ReversePlaceLookupResult }
    >(reversePlaceLookupFn, params, 'Error resolviendo ubicación del mapa');

    return data?.ok && data.result ? data.result : null;
  } catch (error) {
    if (!isBackendUnavailable(error)) {
      throw error;
    }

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
      description: String(item.display_name || item.name || 'Ubicación seleccionada'),
      structured_formatting: {
        main_text: String(item.name || item.display_name || 'Ubicación seleccionada'),
        secondary_text: String(item.display_name || '').replace(String(item.name || ''), '').replace(/^,\s*/, ''),
      },
      latitude: Number.isFinite(lat) ? lat : params.latitude,
      longitude: Number.isFinite(lon) ? lon : params.longitude,
    };
  }
}

export async function getRouteDirections(params: {
  origin: string;
  destination: string;
}): Promise<RouteDirectionsResponse> {
  return callCallableWithPolicy<typeof params, RouteDirectionsResponse>(
    getRouteDirectionsFn,
    params,
    'Error obteniendo direcciones'
  );
}

export async function getRoadDirections(params: {
  origin: { latitude: number; longitude: number };
  destination: { latitude: number; longitude: number };
  profile?: 'driving' | 'foot';
}): Promise<CoordinateDirectionsResponse> {
  try {
    return await fetchRouteBetweenCoordinatesDirect(params);
  } catch (error) {
    if (isBackendUnavailable(error)) {
      throw error;
    }

    throw error;
  }
}

export async function calculateEta(params: {
  busLocation: { latitude: number; longitude: number };
  stopLocation: { latitude: number; longitude: number };
  userKey?: string | null;
  isGuest?: boolean;
}): Promise<EtaResponse> {
  const guestUsage = await consumeMapUsage({
    eventType: 'eta',
    userKey: params.userKey,
    isGuest: params.isGuest,
  });

  if (!guestUsage.allowed) {
    return {
      ok: false,
      eta: undefined,
      usageBlocked: true,
      usageStatus: guestUsage,
    } as EtaResponse & { usageBlocked: boolean; usageStatus: typeof guestUsage };
  }

  // For ETA updates, force a fresh token before the call to avoid stale auth state.
  if (auth.currentUser) {
    try {
      await auth.currentUser.getIdToken(true);
    } catch {
      // Ignore and let callable error handling provide a user-facing outcome.
    }
  }

  return callCallableWithPolicy<typeof params, EtaResponse>(
    calculateEtaFn,
    params,
    'Error calculando ETA'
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
