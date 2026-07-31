import { supabase } from '../utils/supabase';
import { haversineDistanceMeters } from '../utils/geo';

export interface TransportCoordinate {
  latitude: number;
  longitude: number;
}

export interface TransportTerminal {
  id: string;
  name: string;
  opening_time?: string | null;
  closing_time?: string | null;
}

export interface TransportStop {
  id: string;
  name: string;
  type: string;
  has_shelter: boolean;
  global_index: number | null;
  lat: number | null;
  lng: number | null;
}

export interface TransportRoute {
  id: string;
  name: string;
  origin: string;
  destination: string;
  polyline: string | null;
  originTerminalName: string;
  destinationTerminalName: string;
}

export interface TransportRouteStop {
  routeId: string;
  stopId: string;
  stopOrder: number;
  stop: TransportStop;
}

export interface TransportStopSegment {
  routeId: string;
  fromStopId: string;
  toStopId: string;
  avgSeconds: number;
  distanceMeters: number;
}

export interface RouteSearchResult {
  route: TransportRoute;
  routeStops: TransportRouteStop[];
}

export interface DestinationRouteSuggestion {
  route: TransportRoute;
  originStop: TransportStop;
  destinationStop: TransportStop;
  routeStops: TransportRouteStop[];
  stopsOnPath: TransportStop[];
  originDistanceMeters: number;
  destinationDistanceMeters: number;
  approxDistanceMeters: number;
  approxDurationSeconds: number;
  explanation: string;
}

export interface SearchLogInput {
  mode: 'destination_mode' | 'routes_mode';
  origin?: TransportCoordinate | null;
  destination?: TransportCoordinate | null;
  selectedRouteId?: string | null;
  selectedOriginStopId?: string | null;
  selectedDestinationStopId?: string | null;
  passengerId?: string | null;
  deviceId?: string | null;
}

interface TransportGraph {
  terminalsById: Map<string, TransportTerminal>;
  routes: TransportRoute[];
  routeStopsByRouteId: Map<string, TransportRouteStop[]>;
  segmentsByRouteId: Map<string, TransportStopSegment[]>;
}

const DEFAULT_DESTINATION_RADIUS_METERS = 450;

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function toNumber(value: unknown) {
  const numericValue = Number(value ?? 0);
  return Number.isFinite(numericValue) ? numericValue : 0;
}

async function loadTransportGraph(): Promise<TransportGraph> {
  const client = supabase;
  if (!client) {
    return {
      terminalsById: new Map(),
      routes: [],
      routeStopsByRouteId: new Map(),
      segmentsByRouteId: new Map(),
    };
  }

  const [routesResponse, terminalsResponse, stopsResponse, routeStopsResponse, segmentsResponse] = await Promise.all([
    client.from('routes').select('id, name, origin, destination, polyline').order('name'),
    client.from('terminals').select('id, name, opening_time, closing_time').order('name'),
    client.from('stops').select('id, name, type, has_shelter, global_index, lat, lng').order('name'),
    client.from('route_stops').select('route_id, stop_id, stop_order').order('route_id').order('stop_order'),
    client.from('stop_segments').select('route_id, from_stop, to_stop, avg_seconds, distance_meters').order('route_id'),
  ]);

  const terminals = (terminalsResponse.data ?? []) as Array<TransportTerminal>;
  const routes = (routesResponse.data ?? []) as Array<{
    id: string;
    name: string;
    origin: string;
    destination: string;
    polyline: string | null;
  }>;
  const stops = (stopsResponse.data ?? []) as Array<TransportStop>;
  const routeStops = (routeStopsResponse.data ?? []) as Array<{ route_id: string; stop_id: string; stop_order: number }>;
  const segments = (segmentsResponse.data ?? []) as Array<{
    route_id: string;
    from_stop: string;
    to_stop: string;
    avg_seconds: number;
    distance_meters: number;
  }>;

  const terminalsById = new Map(terminals.map((terminal) => [terminal.id, terminal]));
  const stopsById = new Map(stops.map((stop) => [stop.id, stop]));
  const routeStopsByRouteId = new Map<string, TransportRouteStop[]>();
  const segmentsByRouteId = new Map<string, TransportStopSegment[]>();

  for (const routeStop of routeStops) {
    const stop = stopsById.get(routeStop.stop_id);
    if (!stop) {
      continue;
    }

    const nextList = routeStopsByRouteId.get(routeStop.route_id) ?? [];
    nextList.push({
      routeId: routeStop.route_id,
      stopId: routeStop.stop_id,
      stopOrder: toNumber(routeStop.stop_order),
      stop,
    });
    routeStopsByRouteId.set(routeStop.route_id, nextList);
  }

  for (const segment of segments) {
    const nextList = segmentsByRouteId.get(segment.route_id) ?? [];
    nextList.push({
      routeId: segment.route_id,
      fromStopId: segment.from_stop,
      toStopId: segment.to_stop,
      avgSeconds: toNumber(segment.avg_seconds),
      distanceMeters: toNumber(segment.distance_meters),
    });
    segmentsByRouteId.set(segment.route_id, nextList);
  }

  return {
    terminalsById,
    routes: routes.map((route) => ({
      id: route.id,
      name: route.name,
      origin: route.origin,
      destination: route.destination,
      polyline: route.polyline ?? null,
      originTerminalName: terminalsById.get(route.origin)?.name ?? '',
      destinationTerminalName: terminalsById.get(route.destination)?.name ?? '',
    })),
    routeStopsByRouteId,
    segmentsByRouteId,
  };
}

function buildOrderedRouteStops(routeId: string, graph: TransportGraph) {
  const routeStops = graph.routeStopsByRouteId.get(routeId) ?? [];
  return [...routeStops]
    .sort((a, b) => a.stopOrder - b.stopOrder)
    .filter((routeStop) => Number.isFinite(routeStop.stop.lat) && Number.isFinite(routeStop.stop.lng));
}

function buildPathMetrics(routeStops: TransportRouteStop[], startIndex: number, endIndex: number, segments: TransportStopSegment[]) {
  let approxDurationSeconds = 0;
  let approxDistanceMeters = 0;

  for (let index = startIndex; index < endIndex; index += 1) {
    const currentStop = routeStops[index]?.stop;
    const nextStop = routeStops[index + 1]?.stop;

    if (!currentStop || !nextStop) {
      continue;
    }

    const matchingSegment = segments.find((segment) => (
      (segment.fromStopId === currentStop.id && segment.toStopId === nextStop.id)
      || (segment.fromStopId === nextStop.id && segment.toStopId === currentStop.id)
    ));

    if (matchingSegment) {
      approxDurationSeconds += matchingSegment.avgSeconds;
      approxDistanceMeters += matchingSegment.distanceMeters;
      continue;
    }

    const fallbackDistance = haversineDistanceMeters(
      { latitude: Number(currentStop.lat), longitude: Number(currentStop.lng) },
      { latitude: Number(nextStop.lat), longitude: Number(nextStop.lng) }
    );

    approxDistanceMeters += fallbackDistance;
    approxDurationSeconds += Math.max(90, fallbackDistance / 4.5);
  }

  return {
    approxDurationSeconds,
    approxDistanceMeters,
  };
}

function toRouteSuggestion(route: TransportRoute, routeStops: TransportRouteStop[], originCandidate: TransportRouteStop, destinationCandidate: TransportRouteStop, graph: TransportGraph): DestinationRouteSuggestion {
  const startIndex = routeStops.findIndex((item) => item.stopId === originCandidate.stopId);
  const endIndex = routeStops.findIndex((item) => item.stopId === destinationCandidate.stopId);
  const pathStops = routeStops.slice(startIndex, endIndex + 1);
  const metrics = buildPathMetrics(routeStops, startIndex, endIndex, graph.segmentsByRouteId.get(route.id) ?? []);

  return {
    route,
    originStop: originCandidate.stop,
    destinationStop: destinationCandidate.stop,
    routeStops,
    stopsOnPath: pathStops.map((item) => item.stop),
    originDistanceMeters: 0,
    destinationDistanceMeters: 0,
    approxDistanceMeters: metrics.approxDistanceMeters,
    approxDurationSeconds: metrics.approxDurationSeconds,
    explanation: `Camina hasta ${originCandidate.stop.name}, toma ${route.name} y bájate en ${destinationCandidate.stop.name}.`,
  };
}

export async function searchRoutesByText(query: string): Promise<RouteSearchResult[]> {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) {
    return [];
  }

  const graph = await loadTransportGraph();
  return graph.routes
    .filter((route) => {
      const combinedText = normalizeText([
        route.name,
        route.originTerminalName,
        route.destinationTerminalName,
      ].join(' '));
      return combinedText.includes(normalizedQuery);
    })
    .map((route) => ({
      route,
      routeStops: graph.routeStopsByRouteId.get(route.id) ?? [],
    }));
}

export async function suggestRouteForDestination(origin: TransportCoordinate, destination: TransportCoordinate, radiusMeters = DEFAULT_DESTINATION_RADIUS_METERS): Promise<DestinationRouteSuggestion | null> {
  const graph = await loadTransportGraph();
  if (graph.routes.length === 0) {
    return null;
  }

  const candidates: Array<DestinationRouteSuggestion & { score: number }> = [];

  for (const route of graph.routes) {
    const orderedRouteStops = buildOrderedRouteStops(route.id, graph);
    if (orderedRouteStops.length < 2) {
      continue;
    }

    const originCandidates = orderedRouteStops.filter((routeStop) => {
      const latitude = Number(routeStop.stop.lat);
      const longitude = Number(routeStop.stop.lng);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return false;
      }

      const distance = haversineDistanceMeters(origin, { latitude, longitude });
      return distance <= radiusMeters;
    });

    const destinationCandidates = orderedRouteStops.filter((routeStop) => {
      const latitude = Number(routeStop.stop.lat);
      const longitude = Number(routeStop.stop.lng);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return false;
      }

      const distance = haversineDistanceMeters(destination, { latitude, longitude });
      return distance <= radiusMeters;
    });

    for (const originCandidate of originCandidates) {
      for (const destinationCandidate of destinationCandidates) {
        if (destinationCandidate.stopOrder <= originCandidate.stopOrder) {
          continue;
        }

        const originDistanceMeters = haversineDistanceMeters(origin, {
          latitude: Number(originCandidate.stop.lat),
          longitude: Number(originCandidate.stop.lng),
        });
        const destinationDistanceMeters = haversineDistanceMeters(destination, {
          latitude: Number(destinationCandidate.stop.lat),
          longitude: Number(destinationCandidate.stop.lng),
        });
        const metrics = toRouteSuggestion(route, orderedRouteStops, originCandidate, destinationCandidate, graph);
        const score = originDistanceMeters + destinationDistanceMeters + (destinationCandidate.stopOrder - originCandidate.stopOrder) * 120;

        candidates.push({
          ...metrics,
          originDistanceMeters,
          destinationDistanceMeters,
          score,
        });
      }
    }
  }

  const bestCandidate = candidates.sort((a, b) => a.score - b.score)[0];
  if (!bestCandidate) {
    return null;
  }

  return bestCandidate;
}

export async function recordSearchLog(input: SearchLogInput) {
  const client = supabase;
  if (!client) {
    return;
  }

  try {
    await client.from('search_logs').insert({
      passenger_id: input.passengerId ?? null,
      device_id: input.deviceId ?? null,
      origin_lat: input.origin?.latitude ?? null,
      origin_lng: input.origin?.longitude ?? null,
      destination_lat: input.destination?.latitude ?? null,
      destination_lng: input.destination?.longitude ?? null,
      selected_route_id: input.selectedRouteId ?? null,
      selected_origin_stop_id: input.selectedOriginStopId ?? null,
      selected_destination_stop_id: input.selectedDestinationStopId ?? null,
      mode: input.mode,
    });
  } catch {
    // El log es best-effort.
  }
}

export async function listTransportRoutes(): Promise<RouteSearchResult[]> {
  const graph = await loadTransportGraph();
  return graph.routes.map((route) => ({
    route,
    routeStops: graph.routeStopsByRouteId.get(route.id) ?? [],
  }));
}