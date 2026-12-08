import { httpsCallable } from 'firebase/functions';
import { collection, doc, getDoc, getDocs, orderBy, query, where } from 'firebase/firestore';
import { db, fn } from './firebaseApp';
import { supabase } from '../utils/supabase';
import { fetchAllRows } from '../utils/fetchAllRows';
import type { RouteData, RouteItem } from '../features/routes/types';
import type { TransportRouteStop, TransportStop } from '../services/supabaseTransport';
import { resolveWithFallback } from '../utils/resolveWithFallback';
import { translate } from './i18n';

export interface RouteCoordinates {
  latitude: number;
  longitude: number;
}

export interface RouteAnchorPointInput {
  label: string;
  kind: 'start' | 'mid' | 'end' | 'waypoint';
  coordinates: RouteCoordinates;
  order?: number;
}

export interface RouteStopInput {
  id?: string;
  name: string;
  time: string;
  coordinates: RouteCoordinates;
  isActive?: boolean;
  order?: number;
}

export interface RouteUpsertInput {
  name: string;
  code: string;
  origin: string;
  midpoint: string;
  destination: string;
  frequency: string;
  fare: string;
  status?: 'active' | 'limited' | 'maintenance';
  activeBuses?: number;
  color?: string;
  isActive?: boolean;
  /** El backend calcula esto desde OSRM; el cliente puede omitirlo. */
  geometryPolyline?: string;
  anchorPoints: RouteAnchorPointInput[];
  bounds?: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
  stops?: RouteStopInput[];
}

// ---------------------------------------------------------------------------
// Mapeo de tipos Supabase → tipos de la app
// ---------------------------------------------------------------------------

function mapTransportRouteToRouteItem(route: {
  id: string;
  name: string;
  origin: string;
  destination: string;
  polyline: string | null;
}): RouteItem {
  return {
    id: route.id,
    name: route.name,
    code: '',
    origin: route.origin,
    midpoint: '',
    destination: route.destination,
    frequency: '',
    fare: '',
    status: 'active',
    activeBuses: 0,
    color: undefined,
    isActive: true,
    geometryPolyline: route.polyline ?? '',
    anchorPointsCount: 0,
  };
}

/** Formatea un precio crudo de Supabase (string/number) a "$1.00". Devuelve undefined si no es válido. */
function formatFare(raw: unknown): string | undefined {
  if (raw === null || raw === undefined || raw === '') {
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return undefined;
  }
  return `$${value.toFixed(2)}`;
}

function mapTransportRouteStopsToRouteStops(routeStops: TransportRouteStop[]): Array<{
  id: string;
  name: string;
  time: string;
  coordinates: { latitude: number; longitude: number };
  isActive: boolean;
  order: number;
}> {
  return routeStops
    .filter((rs) => Number.isFinite(rs.stop.lat) && Number.isFinite(rs.stop.lng))
    .map((rs) => ({
      id: rs.stop.id,
      name: rs.stop.name,
      time: '',
      coordinates: {
        latitude: Number(rs.stop.lat),
        longitude: Number(rs.stop.lng),
      },
      isActive: true,
      order: rs.stopOrder,
    }));
}

function mapTransportRouteToRouteData(
  route: {
    id: string;
    name: string;
    origin: string;
    destination: string;
    polyline: string | null;
  },
  routeStops: TransportRouteStop[],
): RouteData {
  const stops = mapTransportRouteStopsToRouteStops(routeStops).map((s) => ({
    ...s,
    id: s.id,
    name: s.name,
    time: s.time,
    coordinates: s.coordinates,
    isActive: s.isActive,
    order: s.order,
  }));

  // `route.origin`/`route.destination` son UUIDs de terminal; para la UI derivamos nombres
  // legibles de la primera/última parada. Nunca exponemos el UUID al usuario.
  const originName = stops[0]?.name ?? '';
  const destinationName = stops[stops.length - 1]?.name ?? '';

  return {
    ...mapTransportRouteToRouteItem(route),
    origin: originName,
    destination: destinationName,
    startPoint: originName,
    midpoint: '',
    endPoint: destinationName,
    anchorPoints: [],
    bounds: undefined,
    stops,
  };
}

// ---------------------------------------------------------------------------
// Consultas Supabase
// ---------------------------------------------------------------------------

// Caché en memoria del listado de rutas: evita repetir las 5 consultas Supabase (routes,
// terminals, route_stops, stops, fares) en cada llamada (fallbacks de routesApi, selección
// de ruta más cercana, etc.). TTL corto para reflejar cambios de rutas sin recargar la app.
const ROUTES_CACHE_TTL_MS = 60 * 1000;
let routesFromSupabaseCache: { value: RouteItem[]; expiresAt: number } | null = null;

export function clearRoutesCache() {
  routesFromSupabaseCache = null;
}

async function getRoutesFromSupabase(): Promise<RouteItem[]> {
  if (routesFromSupabaseCache && routesFromSupabaseCache.expiresAt > Date.now()) {
    return routesFromSupabaseCache.value;
  }

  const client = supabase;
  if (!client) {
    throw new Error(translate('system.routesUnavailable'));
  }

  // Traemos en paralelo las 5 tablas necesarias para resolver NOMBRES (no UUIDs) y tarifas.
  // Hacemos el JOIN en el cliente porque `routes.origin`/`routes.destination` guardan IDs de
  // terminal (UUID) y `fares` referencia paradas por `stop_order` (from_stop_seq / to_stop_seq).
  const [routesRes, terminalsRes, routeStopsRes, stopsRes, faresRes] = await Promise.all([
    fetchAllRows((from, to) =>
      client.from('routes').select('id, name, origin, destination, polyline').order('name').order('id').range(from, to)),
    fetchAllRows((from, to) => client.from('terminals').select('id, name').order('id').range(from, to)),
    fetchAllRows((from, to) =>
      client.from('route_stops').select('route_id, stop_id, stop_order').order('route_id').order('stop_order').order('stop_id').range(from, to)),
    fetchAllRows((from, to) => client.from('stops').select('id, name').order('id').range(from, to)),
    // `fares` es opcional: si la tabla no existe o RLS la bloquea, seguimos sin tarifas.
    fetchAllRows((from, to) =>
      client.from('fares').select('route_id, from_stop_seq, to_stop_seq, price_general, price_student').order('id').range(from, to)),
  ]);

  if (routesRes.error) {
    throw new Error(translate('system.routesLoadFailed'));
  }
  if (faresRes.error) {
    console.warn('[routesApi] No se pudieron cargar tarifas (fares):', faresRes.error.message);
  }

  // UUID de terminal → nombre; UUID de parada → nombre.
  const terminalNameById = new Map<string, string>(
    (terminalsRes.data ?? []).map((terminal: any) => [terminal.id, terminal.name]),
  );
  const stopNameById = new Map<string, string>(
    (stopsRes.data ?? []).map((stop: any) => [stop.id, stop.name]),
  );

  // Por ruta: paradas ordenadas por stop_order, con su nombre resuelto.
  const stopsByRoute = new Map<string, Array<{ order: number; name: string }>>();
  for (const rs of routeStopsRes.data ?? []) {
    const list = stopsByRoute.get(rs.route_id) ?? [];
    list.push({ order: Number(rs.stop_order), name: stopNameById.get(rs.stop_id) ?? '' });
    stopsByRoute.set(rs.route_id, list);
  }
  for (const list of stopsByRoute.values()) {
    list.sort((a, b) => a.order - b.order);
  }

  // Tarifa representativa por ruta: la de mayor cobertura (viaje de punta a punta).
  interface RepFare {
    from: number;
    to: number;
    general?: string;
    student?: string;
  }
  const fareByRoute = new Map<string, RepFare>();
  for (const fare of faresRes.data ?? []) {
    const from = Number(fare.from_stop_seq);
    const to = Number(fare.to_stop_seq);
    const span = to - from;
    const current = fareByRoute.get(fare.route_id);
    const currentSpan = current ? current.to - current.from : -Infinity;
    if (!current || span > currentSpan) {
      fareByRoute.set(fare.route_id, {
        from,
        to,
        general: formatFare(fare.price_general),
        student: formatFare(fare.price_student),
      });
    }
  }

  const mapped = (routesRes.data ?? []).map((route: any) => {
    const orderedStops = stopsByRoute.get(route.id) ?? [];
    const nameByOrder = new Map(orderedStops.map((s) => [s.order, s.name]));
    const fare = fareByRoute.get(route.id);

    // Nombres de origen/destino, en orden de preferencia y SIEMPRE legibles:
    // 1) paradas de la tarifa (from/to seq) · 2) terminales · 3) primera/última parada.
    const firstStopName = orderedStops[0]?.name ?? '';
    const lastStopName = orderedStops[orderedStops.length - 1]?.name ?? '';
    const originName =
      (fare && nameByOrder.get(fare.from)) ||
      terminalNameById.get(route.origin) ||
      firstStopName ||
      '';
    const destinationName =
      (fare && nameByOrder.get(fare.to)) ||
      terminalNameById.get(route.destination) ||
      lastStopName ||
      '';

    return {
      ...mapTransportRouteToRouteItem({
        id: route.id,
        name: route.name,
        origin: originName,
        destination: destinationName,
        polyline: route.polyline ?? null,
      }),
      fareGeneral: fare?.general,
      fareStudent: fare?.student,
      fare: fare?.general ?? '',
    };
  });

  routesFromSupabaseCache = { value: mapped, expiresAt: Date.now() + ROUTES_CACHE_TTL_MS };
  return mapped;
}

async function getRouteDetailFromSupabase(routeId: string): Promise<RouteData | null> {
  const client = supabase;
  if (!client) {
    throw new Error(translate('system.routesUnavailable'));
  }

  // 1. Obtener la ruta
  const { data: route, error: routeError } = await client
    .from('routes')
    .select('id, name, origin, destination, polyline')
    .eq('id', routeId)
    .single();

  // PGRST116: no existe. 22P02: el id no es uuid (ruta de Firestore). El resto son fallos reales.
  if (routeError && routeError.code !== 'PGRST116' && routeError.code !== '22P02') {
    throw new Error(routeError.message);
  }

  if (routeError || !route) {
    return null;
  }

  // 2. Obtener route_stops ordenados
  const { data: routeStopsRaw, error: stopsError } = await client
    .from('route_stops')
    .select('route_id, stop_id, stop_order')
    .eq('route_id', routeId)
    .order('stop_order', { ascending: true });

  if (stopsError) {
    throw new Error(stopsError.message);
  }

  if (!routeStopsRaw || routeStopsRaw.length === 0) {
    // Ruta sin paradas: devolver solo info básica
    return mapTransportRouteToRouteData(
      {
        id: route.id,
        name: route.name,
        origin: route.origin,
        destination: route.destination,
        polyline: route.polyline ?? null,
      },
      [],
    );
  }

  // 3. Obtener detalles de las paradas
  const stopIds = routeStopsRaw.map((rs) => rs.stop_id);
  const { data: stopsData, error: stopsDetailError } = await client
    .from('stops')
    .select('id, name, type, has_shelter, global_index, lat, lng')
    .in('id', stopIds);

  if (stopsDetailError) {
    throw new Error(stopsDetailError.message);
  }

  if (!stopsData) {
    return mapTransportRouteToRouteData(
      {
        id: route.id,
        name: route.name,
        origin: route.origin,
        destination: route.destination,
        polyline: route.polyline ?? null,
      },
      [],
    );
  }

  // 4. Unir route_stops con stops
  const stopsById = new Map<string, TransportStop>(
    stopsData.map((stop) => [stop.id, stop]),
  );

  const routeStops: TransportRouteStop[] = routeStopsRaw
    .map((rs) => {
      const stop = stopsById.get(rs.stop_id);
      if (!stop) return null;
      return {
        routeId: rs.route_id,
        stopId: rs.stop_id,
        stopOrder: rs.stop_order,
        stop,
      };
    })
    .filter(Boolean) as TransportRouteStop[];

  return mapTransportRouteToRouteData(
    {
      id: route.id,
      name: route.name,
      origin: route.origin,
      destination: route.destination,
      polyline: route.polyline ?? null,
    },
    routeStops,
  );
}

const getRoutesFn = httpsCallable<void, { ok?: boolean; routes?: RouteItem[] }>(fn, 'getRoutes');
const getAdminRoutesFn = httpsCallable<void, { ok?: boolean; routes?: RouteItem[] }>(fn, 'getAdminRoutes');
const getRouteDetailFn = httpsCallable<{ routeId: string }, { ok?: boolean; route?: RouteData }>(fn, 'getRouteDetail');
const createRouteFn = httpsCallable<RouteUpsertInput, { ok?: boolean; routeId?: string }>(fn, 'createRoute');
const updateRouteFn = httpsCallable<{ routeId: string; route: RouteUpsertInput }, { ok?: boolean; routeId?: string }>(fn, 'updateRoute');
const deleteRouteFn = httpsCallable<{ routeId: string }, { ok?: boolean; routeId?: string }>(fn, 'deleteRoute');

export function shouldUseFirestoreFallback(error: unknown): boolean {
  if (typeof error === 'string') {
    return error.trim().length > 0;
  }

  const code = String((error as { code?: string } | null)?.code || '');
  return code === 'functions/permission-denied' || code === 'functions/unauthenticated' || code === 'functions/unavailable';
}

function mapRouteItem(id: string, data: Record<string, unknown>): RouteItem {
  return {
    id,
    name: String(data.name ?? ''),
    code: String(data.code ?? ''),
    origin: String(data.origin ?? ''),
    midpoint: String(data.midpoint ?? ''),
    destination: String(data.destination ?? ''),
    frequency: String(data.frequency ?? ''),
    fare: String(data.fare ?? ''),
    status: (data.status as RouteItem['status']) ?? 'active',
    activeBuses: Number(data.activeBuses ?? 0),
    color: data.color ? String(data.color) : undefined,
    isActive: Boolean(data.isActive ?? true),
    geometryPolyline: String(data.geometryPolyline ?? ''),
    anchorPointsCount: Number(data.anchorPointsCount ?? (Array.isArray(data.anchorPoints) ? data.anchorPoints.length : 0)),
  };
}

async function getRoutesFromFirestore() {
  const routesQuery = query(collection(db, 'routes'), where('isActive', '==', true), orderBy('name'));
  const snapshot = await getDocs(routesQuery);
  return snapshot.docs.map((docSnap) => mapRouteItem(docSnap.id, docSnap.data() as Record<string, unknown>));
}

async function getAdminRoutesFromFirestore() {
  const routesQuery = query(collection(db, 'routes'), orderBy('name'));
  const snapshot = await getDocs(routesQuery);
  return snapshot.docs.map((docSnap) => mapRouteItem(docSnap.id, docSnap.data() as Record<string, unknown>));
}

async function getRouteDetailFromFirestore(routeId: string): Promise<RouteData | null> {
  const routeRef = doc(db, 'routes', routeId);
  const routeSnap = await getDoc(routeRef);

  if (!routeSnap.exists()) {
    return null;
  }

  const routeData = routeSnap.data() as Record<string, unknown>;
  const stopsSnapshot = await getDocs(query(collection(db, 'routes', routeId, 'stops'), orderBy('order')));
  const stops = stopsSnapshot.docs.map((stopSnap) => {
    const stopData = stopSnap.data() as Record<string, unknown>;
    const coordinates = (stopData.coordinates as { latitude?: number; longitude?: number } | undefined) ?? {};

    return {
      id: stopSnap.id,
      name: String(stopData.name ?? ''),
      time: String(stopData.time ?? ''),
      coordinates: {
        latitude: Number(coordinates.latitude ?? 0),
        longitude: Number(coordinates.longitude ?? 0),
      },
      isActive: Boolean(stopData.isActive ?? false),
      order: Number(stopData.order ?? 0),
    };
  });

  return {
    ...mapRouteItem(routeSnap.id, routeData),
    startPoint: String(routeData.origin ?? ''),
    midpoint: String(routeData.midpoint ?? ''),
    endPoint: String(routeData.destination ?? ''),
    anchorPoints: Array.isArray(routeData.anchorPoints) ? routeData.anchorPoints as RouteData['anchorPoints'] : [],
    bounds: routeData.bounds as RouteData['bounds'],
    stops,
  };
}

export async function getRoutes() {
  // Supabase primero; Firebase (callable y luego Firestore) como respaldo.
  return resolveWithFallback<RouteItem[]>(
    getRoutesFromSupabase,
    async () => {
      try {
        const response = await getRoutesFn();
        return response.data?.routes ?? [];
      } catch (error) {
        if (!shouldUseFirestoreFallback(error)) {
          throw error;
        }
        return await getRoutesFromFirestore();
      }
    },
    (routes) => routes.length === 0
  );
}

export async function getAdminRoutes() {
  try {
    const response = await getAdminRoutesFn();
    return response.data?.routes ?? [];
  } catch {
    return await getAdminRoutesFromFirestore();
  }
}

export async function getRouteDetail(routeId: string) {
  return resolveWithFallback<RouteData | null>(
    () => getRouteDetailFromSupabase(routeId),
    async () => {
      try {
        const response = await getRouteDetailFn({ routeId });
        return response.data?.route ?? null;
      } catch (error) {
        if (!shouldUseFirestoreFallback(error)) {
          throw error;
        }
        return await getRouteDetailFromFirestore(routeId);
      }
    },
    (route) => route === null
  );
}

export async function createRoute(route: RouteUpsertInput) {
  const response = await createRouteFn(route);
  return response.data;
}

export async function updateRoute(routeId: string, route: RouteUpsertInput) {
  const response = await updateRouteFn({ routeId, route });
  return response.data;
}

export async function deleteRoute(routeId: string) {
  const response = await deleteRouteFn({ routeId });
  return response.data;
}