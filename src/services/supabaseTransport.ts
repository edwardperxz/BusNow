import { matchStops } from './stopSearch';
import { supabase } from '../utils/supabase';
import { fetchAllRows } from '../utils/fetchAllRows';
import {
  haversineDistanceMeters,
  distanceToPolylineMeters,
  nearestPointOnPolyline,
  isRenderableCoordinate,
} from '../utils/geo';
import { decodePolyline } from '../utils/polyline';
import { filterStopsByDirection } from './routePlanning';
import { addSearchHistoryEntry } from './searchHistoryStore';
import { normalizeDepartureTimes, type RouteSchedule } from '../features/routes/utils/schedules';
import type { RouteFare } from '../features/map/trip/timetable';
import { translate } from './i18n';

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

// Caminata ENTRE dos tramos de bus consecutivos: describe cómo se llega de la parada de bajada del
// tramo anterior a la parada de abordaje del siguiente, cuando ambas rutas NO comparten la misma
// parada (mismo stopId) pero sí hay una parada de la otra ruta a una distancia caminable.
export interface TransferWalk {
  fromStop: TransportStop;
  toStop: TransportStop;
  distanceMeters: number;
  durationSeconds: number;
}

// Un tramo de bus dentro de un viaje: una ruta concreta, desde dónde se aborda hasta dónde se baja.
// Un viaje directo tiene 1 leg; un viaje con un trasbordo tiene 2; con dos trasbordos, 3; etc.
export interface RouteLeg {
  route: TransportRoute;
  routeStops: TransportRouteStop[];
  originStop: TransportStop;
  destinationStop: TransportStop;
  stopsOnPath: TransportStop[];
  approxDistanceMeters: number;
  approxDurationSeconds: number;
  // Caminata que precede a este tramo (viene de la bajada del tramo anterior). `null`/`undefined`
  // en el primer leg (se aborda desde la ubicación del usuario) o cuando el trasbordo es en la
  // misma parada (distancia ~0, no hace falta caminar).
  transferWalkFromPreviousLeg?: TransferWalk | null;
}

export interface DestinationRouteSuggestion {
  // Tramos de bus del viaje completo, en orden. El número de trasbordos reales del viaje
  // (`transferCount`) es `legs.length - 1`: nunca se asume un número fijo de tramos.
  legs: RouteLeg[];
  // Número de trasbordos del viaje (0 = directo, 1 = un cambio de bus, etc.).
  transferCount: number;
  // Compat: ruta/paradas del PRIMER tramo (abordaje) y del ÚLTIMO tramo (bajada final). Para un
  // viaje directo coinciden con el único tramo; para un viaje con trasbordo describen el inicio y
  // el final del recorrido completo, no un tramo intermedio.
  route: TransportRoute;
  originStop: TransportStop;
  destinationStop: TransportStop;
  routeStops: TransportRouteStop[];
  stopsOnPath: TransportStop[];
  originDistanceMeters: number;
  // Qué tan cerca pasa el TRAZADO de la ruta del destino buscado (metros). Decide si hace falta
  // caminar al final: si es <= radio de "misma calle", el bus deja al pasajero prácticamente en el destino.
  destinationDistanceMeters: number;
  // Qué tan lejos está la PARADA de bajada guardada en BD del destino buscado (metros). Permite
  // distinguir "hay una parada justo en el destino" de "la ruta pasa al lado pero sin parada ahí".
  destinationStopDistanceMeters: number;
  // Punto real de bajada SOBRE EL TRAZADO de la ruta, cuando difiere de `destinationStop` porque la
  // ruta pasa cerca del destino pero no hay una parada formal ahí (rutas donde se puede pedir la
  // bajada en cualquier punto del trayecto). `null` cuando la bajada es la propia `destinationStop`.
  alightPoint?: TransportCoordinate | null;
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
  /** uid de Firebase. Solo separa el historial LOCAL: nunca se envía a Supabase. */
  passengerId?: string | null;
  deviceId?: string | null;
  /** Nombre del destino buscado, para el historial local. */
  destinationLabel?: string | null;
}

export interface TransportGraph {
  terminalsById: Map<string, TransportTerminal>;
  routes: TransportRoute[];
  routeStopsByRouteId: Map<string, TransportRouteStop[]>;
  segmentsByRouteId: Map<string, TransportStopSegment[]>;
}

// Distancia máxima razonable entre el destino buscado y el trazado de la ruta más cercana.
// Si ninguna ruta pasa dentro de este radio del destino, no hay una sugerencia útil.
const DEFAULT_MAX_DESTINATION_DISTANCE_METERS = 4000;
/** Radio alrededor de la última parada en el que ya no se ofrece abordar sobre el trazado. */
const END_OF_LINE_METERS = 300;

// Caminata máxima razonable (m) desde la parada de bajada hasta el destino. Gobierna DÓNDE bajarse:
// - Si la parada más cercana al destino queda dentro de este radio, el destino está prácticamente
//   sobre la ruta y el pasajero se baja ahí (aunque sea a mitad de recorrido): la caminata es corta.
// - Si el destino se DESVÍA más que esto del trazado, bajarse en medio de la ruta solo se justifica
//   cuando ahorra más de este radio de caminata frente a seguir hasta el final del trayecto; de lo
//   contrario el pasajero sigue hasta la última parada del recorrido en vez de quedar en medio de la
//   nada. ~5-6 min de caminata a paso normal.
export const MAX_ALIGHT_WALK_METERS = 400;
// El bus para donde se le pide: si la parada más cercana queda a más de esto del destino y la calle
// pasa más cerca, se propone bajar en la calle.
export const MAX_STOP_WALK_BEFORE_ROAD_METERS = 100;

/** ¿Bajarse en el punto de la calle más cercano al destino en vez de en una parada? Exportada para pruebas. */
export function shouldAlightOnRoad(nearestStopMeters: number, roadMeters: number): boolean {
  if (roadMeters > MAX_ALIGHT_WALK_METERS) return false;
  return nearestStopMeters > MAX_STOP_WALK_BEFORE_ROAD_METERS && roadMeters < nearestStopMeters;
}

// Al elegir entre rutas se MINIMIZA la caminata TOTAL del viaje (al abordaje + final al destino).
// Diferencias de caminata total por debajo de este epsilon se consideran empate; ahí se prefiere la
// ruta que pasa más cerca del destino. Evita que unos pocos metros de caminata cambien la elección.
const WALK_TIE_EPSILON_METERS = 50;

// Cache de polylines decodificadas (por contenido) para no decodificar la misma varias veces.
const decodedPolylineCache = new Map<string, TransportCoordinate[] | null>();

// Cache del grafo de transporte: evita refetchear 5 tablas en cada búsqueda/tecla.
// Solo se cachea un grafo con datos, para que un fallo transitorio pueda reintentarse.
let transportGraphCache: TransportGraph | null = null;
let transportGraphPromise: Promise<TransportGraph> | null = null;

export function clearTransportGraphCache() {
  transportGraphCache = null;
  transportGraphPromise = null;
}

function getRouteGeometry(route: TransportRoute): TransportCoordinate[] | null {
  const encoded = route.polyline;
  if (!encoded) {
    return null;
  }

  if (decodedPolylineCache.has(encoded)) {
    return decodedPolylineCache.get(encoded) ?? null;
  }

  let geometry: TransportCoordinate[] | null = null;
  try {
    const decoded = decodePolyline(encoded);
    geometry = decoded.length >= 2 ? decoded : null;
  } catch {
    geometry = null;
  }

  decodedPolylineCache.set(encoded, geometry);
  return geometry;
}

// Qué tan cerca pasa la ruta del destino. Usa el trazado real (polyline) cuando existe,
// porque una ruta puede pasar justo al lado del destino aunque su parada más cercana quede lejos.
// Si la ruta no tiene polyline, se recurre a la parada más cercana como aproximación.
function routeDistanceToDestination(
  route: TransportRoute,
  destination: TransportCoordinate,
  nearestStopDistanceMeters: number
): number {
  const geometry = getRouteGeometry(route);
  if (!geometry) {
    return nearestStopDistanceMeters;
  }

  const polylineDistance = distanceToPolylineMeters(destination, geometry);
  // Nos quedamos con la medida más optimista: el trazado o la parada, lo que quede más cerca.
  return Math.min(polylineDistance, nearestStopDistanceMeters);
}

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

/**
 * Deja fuera del grafo las paradas cuya posición no es un punto real de la Tierra.
 *
 * Es la primera línea de defensa contra datos corruptos: hay paradas guardadas con la longitud sin
 * punto decimal (`-8242429299521820` en lugar de `-82.42429299521820`). Al ser números finitos
 * atravesaban todos los filtros y acababan en el mapa nativo, que en iOS no lanza un error de JS:
 * cierra la aplicación. Una parada menos en un recorrido es un mal mucho menor que una app que se
 * cae al buscar un destino; el aviso deja constancia para arreglar el dato en la BD.
 */
export function keepRenderableStops<T extends { id: string; name: string; lat: number | null; lng: number | null }>(
  stops: T[]
): T[] {
  const invalid: T[] = [];
  const valid = stops.filter((stop) => {
    // `Number(null)` es 0, así que una parada sin coordenadas se colaba como un punto válido en el
    // golfo de Guinea y arrastraba el encuadre del mapa medio mundo: hay que rechazarla explícitamente.
    const ok =
      stop.lat !== null &&
      stop.lat !== undefined &&
      stop.lng !== null &&
      stop.lng !== undefined &&
      isRenderableCoordinate({ latitude: Number(stop.lat), longitude: Number(stop.lng) });
    if (!ok) {
      invalid.push(stop);
    }
    return ok;
  });

  if (invalid.length > 0) {
    console.warn(
      `[transport] ${invalid.length} parada(s) con coordenadas inválidas descartadas (corrige el dato en Supabase): ` +
        invalid.map((stop) => `${stop.name} [${stop.id}] (${stop.lat}, ${stop.lng})`).join('; ')
    );
  }

  return valid;
}

async function loadTransportGraph(): Promise<TransportGraph> {
  if (transportGraphCache) {
    return transportGraphCache;
  }
  if (transportGraphPromise) {
    return transportGraphPromise;
  }

  transportGraphPromise = loadTransportGraphUncached();
  try {
    const graph = await transportGraphPromise;
    // Solo se cachea si trajo rutas, para reintentar ante fallos transitorios (RLS, red, etc.).
    if (graph.routes.length > 0) {
      transportGraphCache = graph;
    }
    return graph;
  } finally {
    transportGraphPromise = null;
  }
}

/** Nombres de los extremos: la terminal o, en las rutas que no acaban en una, su parada extrema. */
export function routeEndNames(
  originTerminal: string | undefined,
  destinationTerminal: string | undefined,
  routeStops: Array<{ stopOrder: number; stop: { name: string } }>
) {
  const ordered = [...routeStops].sort((a, b) => a.stopOrder - b.stopOrder);
  return {
    originTerminalName: originTerminal ?? ordered[0]?.stop.name ?? '',
    destinationTerminalName: destinationTerminal ?? ordered[ordered.length - 1]?.stop.name ?? '',
  };
}

async function loadTransportGraphUncached(): Promise<TransportGraph> {
  const client = supabase;
  if (!client) {
    console.warn('[transport] Supabase no está configurado (EXPO_PUBLIC_SUPABASE_URL / _KEY). No hay rutas ni paradas.');
    throw new Error('transport-unavailable');
  }

  const [routesResponse, terminalsResponse, stopsResponse, routeStopsResponse, segmentsResponse] = await Promise.all([
    fetchAllRows((from, to) =>
      client.from('routes').select('id, name, origin, destination, polyline').order('name').order('id').range(from, to)),
    fetchAllRows((from, to) =>
      client.from('terminals').select('id, name, opening_time, closing_time').order('name').order('id').range(from, to)),
    fetchAllRows((from, to) =>
      client.from('stops').select('id, name, type, has_shelter, global_index, lat, lng').order('name').order('id').range(from, to)),
    fetchAllRows((from, to) =>
      client.from('route_stops').select('route_id, stop_id, stop_order').order('route_id').order('stop_order').order('stop_id').range(from, to)),
    fetchAllRows((from, to) =>
      client.from('stop_segments').select('route_id, from_stop, to_stop, avg_seconds, distance_meters').order('route_id').order('id').range(from, to)),
  ]);

  // Los errores de Supabase (p. ej. RLS) dejaban el grafo vacío en silencio: ahora se registran.
  const responsesByTable: Array<[string, { error: { message: string } | null }]> = [
    ['routes', routesResponse],
    ['terminals', terminalsResponse],
    ['stops', stopsResponse],
    ['route_stops', routeStopsResponse],
    ['stop_segments', segmentsResponse],
  ];
  for (const [table, response] of responsesByTable) {
    if (response.error) {
      console.warn(`[transport] Error cargando '${table}':`, response.error.message);
    }
  }

  // Sin rutas o paradas no hay nada que ofrecer: se propaga el fallo para que la interfaz muestre
  // "reintentar" en lugar de una lista vacía que parece "no hay rutas".
  if (routesResponse.error || stopsResponse.error || routeStopsResponse.error) {
    throw new Error('transport-unavailable');
  }

  const terminals = (terminalsResponse.data ?? []) as Array<TransportTerminal>;
  const routes = (routesResponse.data ?? []) as Array<{
    id: string;
    name: string;
    origin: string;
    destination: string;
    polyline: string | null;
  }>;
  const stops = keepRenderableStops((stopsResponse.data ?? []) as Array<TransportStop>);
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
      ...routeEndNames(
        terminalsById.get(route.origin)?.name,
        terminalsById.get(route.destination)?.name,
        routeStopsByRouteId.get(route.id) ?? []
      ),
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

/**
 * Duración de un tramo sin tiempo medido en `stop_segments`: marcha a ~40 km/h más la detención en
 * la parada. Con esto David - Boquete ronda la hora; la fórmula anterior daba dos horas y media.
 */
export function estimateSegmentSeconds(distanceMeters: number): number {
  return distanceMeters / 11 + 25;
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
    approxDurationSeconds += estimateSegmentSeconds(fallbackDistance);
  }

  return {
    approxDurationSeconds,
    approxDistanceMeters,
  };
}

function coordOfStop(stop: TransportStop): TransportCoordinate {
  return { latitude: Number(stop.lat), longitude: Number(stop.lng) };
}

// Construye un único tramo de bus (una ruta, de una parada a otra), con sus métricas de
// distancia/duración aproximadas. Reutilizado tanto para viajes directos como para cada mitad
// de un viaje con trasbordo.
function buildLeg(
  route: TransportRoute,
  orderedRouteStops: TransportRouteStop[],
  originCandidate: TransportRouteStop,
  destinationCandidate: TransportRouteStop,
  graph: TransportGraph
): RouteLeg {
  const startIndex = orderedRouteStops.findIndex((item) => item.stopId === originCandidate.stopId);
  const endIndex = orderedRouteStops.findIndex((item) => item.stopId === destinationCandidate.stopId);
  const pathStops = orderedRouteStops.slice(startIndex, endIndex + 1);
  const metrics = buildPathMetrics(orderedRouteStops, startIndex, endIndex, graph.segmentsByRouteId.get(route.id) ?? []);

  return {
    route,
    routeStops: orderedRouteStops,
    originStop: originCandidate.stop,
    destinationStop: destinationCandidate.stop,
    stopsOnPath: pathStops.map((item) => item.stop),
    approxDistanceMeters: metrics.approxDistanceMeters,
    approxDurationSeconds: metrics.approxDurationSeconds,
  };
}

function toRouteSuggestion(route: TransportRoute, routeStops: TransportRouteStop[], originCandidate: TransportRouteStop, destinationCandidate: TransportRouteStop, graph: TransportGraph): DestinationRouteSuggestion {
  const leg = buildLeg(route, routeStops, originCandidate, destinationCandidate, graph);

  return {
    legs: [leg],
    transferCount: 0,
    route,
    originStop: leg.originStop,
    destinationStop: leg.destinationStop,
    routeStops,
    stopsOnPath: leg.stopsOnPath,
    originDistanceMeters: 0,
    destinationDistanceMeters: 0,
    destinationStopDistanceMeters: 0,
    alightPoint: null,
    approxDistanceMeters: leg.approxDistanceMeters,
    approxDurationSeconds: leg.approxDurationSeconds,
    explanation: translate('system.directTrip', { from: originCandidate.stop.name, route: route.name, to: destinationCandidate.stop.name }),
  };
}

// Penaliza cada trasbordo al comparar "caminata total" entre candidatos: cambiar de bus tiene un
// costo (tiempo de espera, incertidumbre, un pago más) aunque no implique caminar, así que un
// viaje con trasbordo solo debe preferirse sobre uno directo cuando de verdad ahorra bastante
// caminata. Dicho de otro modo: es lo que "vale" en metros caminados ahorrarse un bus. Con 300 m
// se encadenaban buses por diferencias de un par de cuadras; 500 m (~6 min a pie) es el punto en
// el que el pasajero prefiere caminar un poco antes que esperar otro bus.
const TRANSFER_PENALTY_METERS = 500;

// Espera típica estimada por trasbordo (s). La BD no tiene frecuencias, así que se usa un valor
// fijo únicamente para DESEMPATAR por tiempo de viaje, nunca como dato mostrado al usuario.
const TRANSFER_WAIT_SECONDS = 300;

// Caminata total (m) por encima de la cual un itinerario deja de ser útil aunque sea el que menos
// caminata penalizada acumula. Es un filtro blando: si descarta todos los candidatos, se ignora
// (nunca se devuelve "sin ruta" por este motivo).
export const MAX_ACCEPTABLE_TOTAL_WALK_METERS = 1500;

// Máximo de trasbordos que explora el buscador (2 trasbordos = hasta 3 tramos de bus).
const MAX_TRANSFERS = 2;

// Caminata máxima (m) aceptable ENTRE la parada de bajada de un tramo y la de abordaje del
// siguiente para considerarlas "el mismo punto de trasbordo". Incluye el caso de la misma parada
// (distancia 0) como caso particular: no hace falta tratarlo aparte.
const TRANSFER_WALK_MAX_METERS = 250;

// Velocidad de caminata usada para estimar la duración de una caminata de trasbordo (m/s, ~5 km/h).
const WALKING_SPEED_MPS = 1.4;

function buildTransferWalk(fromStop: TransportStop, toStop: TransportStop): TransferWalk | null {
  if (fromStop.id === toStop.id) {
    return null;
  }
  const distanceMeters = haversineDistanceMeters(coordOfStop(fromStop), coordOfStop(toStop));
  if (distanceMeters <= 0) {
    return null;
  }
  return {
    fromStop,
    toStop,
    distanceMeters,
    durationSeconds: Math.max(30, distanceMeters / WALKING_SPEED_MPS),
  };
}

function suggestionFromLegs(
  legs: RouteLeg[],
  origin: TransportCoordinate,
  destinationDistanceMeters: number
): DestinationRouteSuggestion {
  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];
  const stopsOnPath = legs.reduce<TransportStop[]>(
    (acc, leg, index) => (index === 0 ? leg.stopsOnPath : [...acc, ...leg.stopsOnPath.slice(1)]),
    []
  );

  const explanationParts = [translate('system.walkAndTake', { stop: firstLeg.originStop.name, route: firstLeg.route.name })];
  for (let index = 1; index < legs.length; index += 1) {
    const leg = legs[index];
    if (leg.transferWalkFromPreviousLeg) {
      explanationParts.push(translate('system.thenWalkAndTake', { stop: leg.originStop.name, route: leg.route.name }));
    } else {
      explanationParts.push(translate('system.transferTo', { route: leg.route.name, stop: leg.originStop.name }));
    }
  }
  explanationParts.push(translate('system.getOffAt', { stop: lastLeg.destinationStop.name }));

  return {
    legs,
    transferCount: legs.length - 1,
    route: firstLeg.route,
    originStop: firstLeg.originStop,
    destinationStop: lastLeg.destinationStop,
    routeStops: firstLeg.routeStops,
    stopsOnPath,
    originDistanceMeters: haversineDistanceMeters(origin, coordOfStop(firstLeg.originStop)),
    destinationDistanceMeters,
    destinationStopDistanceMeters: destinationDistanceMeters,
    alightPoint: null,
    approxDistanceMeters: legs.reduce((sum, leg) => sum + leg.approxDistanceMeters, 0),
    approxDurationSeconds: legs.reduce((sum, leg) => sum + leg.approxDurationSeconds, 0),
    explanation: explanationParts.join(', '),
  };
}

// Límite de seguridad contra explosión combinatoria: nunca se generan más candidatos con
// trasbordo que este número, independientemente de cuántas rutas/paradas haya en el grafo.
const MAX_TRANSFER_CANDIDATES = 400;

// Cuántas paradas de abordaje cercanas al usuario se prueban por ruta al sembrar la búsqueda de
// trasbordos. Con 1 (comportamiento anterior) se perdían itinerarios válidos por unos metros.
const MAX_ORIGIN_STOP_CANDIDATES = 3;

// Busca viajes con hasta `MAX_TRANSFERS` trasbordos mediante una exploración en anchura (BFS) sobre
// el grafo de rutas: cada tramo de bus es una arista, y se puede pasar de un tramo al siguiente
// tanto por una parada compartida (mismo `stopId`, caminata 0) como por CUALQUIER parada de otra
// ruta que quede a ≤ `TRANSFER_WALK_MAX_METERS` de la parada de bajada (caminata de trasbordo).
// Los tramos intermedios no repiten ruta (evita ciclos triviales tipo A→B→A).
export function buildTransferCandidatesFromGraph(
  graph: TransportGraph,
  origin: TransportCoordinate,
  destination: TransportCoordinate,
  maxDestinationDistanceMeters: number
): DestinationRouteSuggestion[] {
  const candidates: DestinationRouteSuggestion[] = [];
  const routeStopsCache = new Map<string, TransportRouteStop[]>();
  const orderedStopsOf = (routeId: string) => {
    let stops = routeStopsCache.get(routeId);
    if (!stops) {
      stops = buildOrderedRouteStops(routeId, graph);
      routeStopsCache.set(routeId, stops);
    }
    return stops;
  };

  const extend = (
    priorLegs: RouteLeg[],
    visitedRouteIds: Set<string>,
    route: TransportRoute,
    stops: TransportRouteStop[],
    boarding: TransportRouteStop,
    incomingWalk: TransferWalk | null
  ) => {
    if (candidates.length >= MAX_TRANSFER_CANDIDATES) {
      return;
    }

    const boardingIndex = stops.findIndex((item) => item.stopId === boarding.stopId);
    const nextVisited = new Set(visitedRouteIds);
    nextVisited.add(route.id);

    for (let alightIndex = boardingIndex + 1; alightIndex < stops.length; alightIndex += 1) {
      const alighting = stops[alightIndex];
      const leg = buildLeg(route, stops, boarding, alighting, graph);
      if (incomingWalk) {
        leg.transferWalkFromPreviousLeg = incomingWalk;
      }
      const legs = [...priorLegs, leg];

      // Opción A: cerrar el viaje aquí (caminata final hasta el destino).
      const destinationDistanceMeters = haversineDistanceMeters(destination, coordOfStop(alighting.stop));
      if (legs.length > 1 && destinationDistanceMeters <= maxDestinationDistanceMeters) {
        candidates.push(suggestionFromLegs(legs, origin, destinationDistanceMeters));
      }

      // Opción B: seguir con un trasbordo más, si no se alcanzó el límite.
      if (legs.length - 1 >= MAX_TRANSFERS || candidates.length >= MAX_TRANSFER_CANDIDATES) {
        continue;
      }

      for (const nextRoute of graph.routes) {
        if (nextVisited.has(nextRoute.id)) {
          continue;
        }
        const nextStops = orderedStopsOf(nextRoute.id);
        if (nextStops.length < 2) {
          continue;
        }

        // Parada de abordaje de `nextRoute` más cercana a la bajada actual (candidata al trasbordo).
        const boardingOptions = nextStops.slice(0, nextStops.length - 1);
        if (boardingOptions.length === 0) {
          continue;
        }
        const nextBoarding = boardingOptions.reduce((best, current) =>
          haversineDistanceMeters(coordOfStop(alighting.stop), coordOfStop(current.stop)) <
          haversineDistanceMeters(coordOfStop(alighting.stop), coordOfStop(best.stop))
            ? current
            : best
        );
        const transferDistanceMeters = haversineDistanceMeters(coordOfStop(alighting.stop), coordOfStop(nextBoarding.stop));
        if (transferDistanceMeters > TRANSFER_WALK_MAX_METERS) {
          continue;
        }

        const transferWalk = buildTransferWalk(alighting.stop, nextBoarding.stop);
        extend(legs, nextVisited, nextRoute, nextStops, nextBoarding, transferWalk);
      }
    }
  };

  for (const routeA of graph.routes) {
    const stopsA = orderedStopsOf(routeA.id);
    if (stopsA.length < 2) {
      continue;
    }
    const boardingOptionsA = stopsA.slice(0, stopsA.length - 1);
    if (boardingOptionsA.length === 0) {
      continue;
    }
    // Se prueban varias paradas de abordaje cercanas al usuario, no solo la más cercana: con una
    // sola candidata, una ruta que pasa junto al usuario podía quedar descartada porque su parada
    // más próxima no encadenaba con ningún trasbordo útil.
    const nearestBoardingOptions = [...boardingOptionsA]
      .sort(
        (a, b) =>
          haversineDistanceMeters(origin, coordOfStop(a.stop)) -
          haversineDistanceMeters(origin, coordOfStop(b.stop))
      )
      .slice(0, MAX_ORIGIN_STOP_CANDIDATES);

    for (const boardingA of nearestBoardingOptions) {
      if (candidates.length >= MAX_TRANSFER_CANDIDATES) {
        break;
      }
      extend([], new Set(), routeA, stopsA, boardingA, null);
    }
  }

  return candidates;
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

interface StopWithDistances {
  routeStop: TransportRouteStop;
  originDistanceMeters: number;
  destinationDistanceMeters: number;
}

// Decide si conviene bajarse en la parada más cercana al destino (true) o seguir hasta el final del
// recorrido (false), a partir de dos distancias en línea recta al destino: la de la parada más
// cercana y la de la última parada del trayecto. Regla:
// - Si la parada más cercana queda a una caminata razonable (≤ radio), el destino está prácticamente
//   sobre la ruta → bájate ahí, aunque sea intermedia.
// - Si el destino se desvía más que eso, bajarse a mitad de ruta solo vale la pena si ahorra más de
//   un radio de caminata frente a seguir hasta el final; de lo contrario conviene seguir hasta la
//   última parada (no dejar al pasajero en medio de la nada).
// Exportada para pruebas.
export function shouldAlightAtNearestStop(
  nearestStopToDestinationMeters: number,
  lastStopToDestinationMeters: number
): boolean {
  if (nearestStopToDestinationMeters <= MAX_ALIGHT_WALK_METERS) {
    return true;
  }
  return lastStopToDestinationMeters - nearestStopToDestinationMeters > MAX_ALIGHT_WALK_METERS;
}

// Aplica `shouldAlightAtNearestStop` a las dos paradas candidatas y devuelve la parada de bajada.
function chooseAlightingStop(
  nearestToDestination: StopWithDistances,
  lastInDirection: StopWithDistances
): StopWithDistances {
  return shouldAlightAtNearestStop(
    nearestToDestination.destinationDistanceMeters,
    lastInDirection.destinationDistanceMeters
  )
    ? nearestToDestination
    : lastInDirection;
}

// Construye todos los candidatos de ruta alcanzables para un origen/destino, ya filtrados por
// cercanía al destino. Sin ordenar (la política de orden la aplica cada consumidor).
async function buildReachableCandidates(
  origin: TransportCoordinate,
  destination: TransportCoordinate,
  options: { maxDestinationDistanceMeters?: number } = {}
): Promise<DestinationRouteSuggestion[]> {
  const graph = await loadTransportGraph();
  if (graph.routes.length === 0) {
    return [];
  }

  const maxDestinationDistanceMeters = options.maxDestinationDistanceMeters ?? DEFAULT_MAX_DESTINATION_DISTANCE_METERS;
  // Se combinan viajes directos y con un trasbordo: `pickBestCandidate` decide cuál conviene según
  // la caminata total (penalizando el trasbordo). Así el número de tramos del viaje depende de si
  // de verdad hace falta cambiar de bus, no de una estructura fija.
  return [
    ...buildCandidatesFromGraph(graph, origin, destination, maxDestinationDistanceMeters),
    ...buildTransferCandidatesFromGraph(graph, origin, destination, maxDestinationDistanceMeters),
  ];
}

// Política de selección PURA (sin red): a partir del grafo de transporte ya cargado, evalúa cada ruta
// y devuelve los candidatos alcanzables. Separarla de `loadTransportGraph` permite verificar con
// pruebas que la parada de bajada elegida es coherente con el trazo que dibuja el mapa
// (ver `src/services/__tests__/routeAlightingTrace.test.ts`).
export function buildCandidatesFromGraph(
  graph: TransportGraph,
  origin: TransportCoordinate,
  destination: TransportCoordinate,
  maxDestinationDistanceMeters: number
): DestinationRouteSuggestion[] {
  // Se evalúa cada ruta y se guarda como candidato antes de elegir, para que la selección
  // sea independiente del orden de iteración.
  const candidates: DestinationRouteSuggestion[] = [];

  for (const route of graph.routes) {
    const orderedRouteStops = buildOrderedRouteStops(route.id, graph);
    if (orderedRouteStops.length < 2) {
      continue;
    }

    // Filtrar paradas por dirección: solo considerar paradas que estén en la dirección
    // general desde el origen hacia el destino (ángulo <= 90°)
    const stopsInDirection = filterStopsByDirection(
      orderedRouteStops.map(rs => rs.stop),
      origin,
      destination
    );

    // Distancia de cada parada (con coordenadas válidas) al origen del pasajero y al destino.
    // Se mide TODAS las paradas del recorrido: la dirección solo restringe la BAJADA (abajo),
    // no el ABORDAJE, para no descartar una parada cercana al usuario por caer "detrás".
    const allStopsWithDistances = orderedRouteStops
      .filter(
        (routeStop) =>
          Number.isFinite(Number(routeStop.stop.lat)) && Number.isFinite(Number(routeStop.stop.lng))
      )
      .map((routeStop) => {
        const coordinate = {
          latitude: Number(routeStop.stop.lat),
          longitude: Number(routeStop.stop.lng),
        };
        return {
          routeStop,
          originDistanceMeters: haversineDistanceMeters(origin, coordinate),
          destinationDistanceMeters: haversineDistanceMeters(destination, coordinate),
        };
      });

    // Para elegir la BAJADA solo se consideran paradas en la dirección general al destino
    // (ángulo ≤ 90°), y así no bajarse en una parada que quede en sentido opuesto al viaje.
    const inDirectionIds = new Set(stopsInDirection.map((s) => s.id));
    const stopsWithDistances = allStopsWithDistances.filter((item) =>
      inDirectionIds.has(item.routeStop.stop.id)
    );

    // Si ninguna parada de esta ruta está en la dirección correcta, se salta la ruta.
    if (stopsWithDistances.length === 0) {
      continue;
    }

    // Parada más cercana al destino en línea recta: la mínima caminata posible en esta ruta.
    const nearestToDestination = stopsWithDistances.reduce((best, current) =>
      current.destinationDistanceMeters < best.destinationDistanceMeters ? current : best
    );

    // Última parada del recorrido en dirección al destino: quedarse en el bus hasta el final natural
    // del trayecto en vez de bajarse en medio de la ruta.
    const lastInDirection = stopsWithDistances.reduce((furthest, current) =>
      current.routeStop.stopOrder > furthest.routeStop.stopOrder ? current : furthest
    );

    // Parada de bajada: cercana al destino, o el final del recorrido si el destino se desvía mucho.
    const destinationPick = chooseAlightingStop(nearestToDestination, lastInDirection);

    // Estas rutas no exigen bajarse justo en una parada formal: el pasajero puede pedir la bajada en
    // cualquier punto del trayecto. Si el TRAZADO real de la ruta pasa cerca del destino (dentro de
    // una caminata razonable) pero la parada más cercana queda lejos (más de esa misma caminata), se
    // usa el punto de la ruta más cercano al destino como bajada real, en vez de forzar esa parada
    // lejana (o seguir hasta el final del recorrido). La parada más cercana se conserva solo como
    // ancla para el recorte del trazo (índice dentro de `routeStops`).
    const geometry = getRouteGeometry(route);
    let alightPoint: TransportCoordinate | null = null;
    let alightPointDistanceMeters: number | null = null;
    if (geometry) {
      const roadProjection = nearestPointOnPolyline(destination, geometry);
      if (
        roadProjection &&
        shouldAlightOnRoad(nearestToDestination.destinationDistanceMeters, roadProjection.distanceMeters)
      ) {
        alightPoint = { latitude: roadProjection.latitude, longitude: roadProjection.longitude };
        alightPointDistanceMeters = roadProjection.distanceMeters;
      }
    }
    const effectiveDestinationPick = alightPoint ? nearestToDestination : destinationPick;

    // Parada de abordaje: la más cercana al pasajero de entre TODAS las paradas previas a la de
    // bajada en el recorrido (el bus las recorre en orden, así que cualquiera que preceda a la
    // bajada es válida). No se filtra por dirección respecto al destino: exigir que el abordaje
    // quede "hacia el destino" desde el usuario descartaba paradas cercanas que caen ligeramente
    // detrás y obligaba a caminar hasta otra más lejana. Aquí siempre se ofrece la más cercana.
    const originOptions = allStopsWithDistances.filter(
      (item) => item.routeStop.stopOrder < effectiveDestinationPick.routeStop.stopOrder
    );
    if (originOptions.length === 0) {
      continue;
    }
    const originPick = originOptions.reduce((best, current) =>
      current.originDistanceMeters < best.originDistanceMeters ? current : best
    );

    // Criterio principal de ORDEN entre rutas: qué tan cerca pasa esta ruta del destino (trazado
    // real). Se mide con la parada más cercana al destino (mejor caso de la ruta), no con la de
    // bajada elegida, para no penalizar a una ruta por decidir seguir hasta el final.
    const routeDestinationDistanceMeters = routeDistanceToDestination(
      route,
      destination,
      nearestToDestination.destinationDistanceMeters
    );

    const suggestion = toRouteSuggestion(
      route,
      orderedRouteStops,
      originPick.routeStop,
      effectiveDestinationPick.routeStop,
      graph
    );
    candidates.push({
      ...suggestion,
      originDistanceMeters: originPick.originDistanceMeters,
      destinationDistanceMeters: routeDestinationDistanceMeters,
      // Distancia de la parada de bajada ELEGIDA al destino real (independiente del trazado): sirve
      // para saber si hay una parada justo en el destino o cuánta caminata final habrá. Si se bajó
      // en un punto de la ruta sin parada, es la distancia de ESE punto al destino (más corta).
      destinationStopDistanceMeters: alightPointDistanceMeters ?? effectiveDestinationPick.destinationDistanceMeters,
      alightPoint,
      explanation: alightPoint
        ? translate('system.directTripOnRoad', { from: originPick.routeStop.stop.name, route: route.name })
        : suggestion.explanation,
    });
  }

  // Solo rutas que realmente pasan cerca del destino.
  return candidates.filter(
    (candidate) => candidate.destinationDistanceMeters <= maxDestinationDistanceMeters
  );
}

// Caminata TOTAL a pie de un viaje: caminata al abordaje + caminata final (parada de bajada →
// destino). Es la métrica que decide qué ruta se ofrece: caminar NO es obligatorio cuando puede
// evitarse, así que una ruta que aborda junto al usuario y/o deja sobre el destino (caminata ~0)
// siempre gana. Exportada para pruebas.
export function totalWalkMeters(candidate: DestinationRouteSuggestion): number {
  return rawWalkMeters(candidate) + candidate.transferCount * TRANSFER_PENALTY_METERS;
}

// Metros que el pasajero camina DE VERDAD (sin la penalización virtual por trasbordo): abordaje +
// caminatas de trasbordo + tramo final. Es lo que se compara contra el techo de caminata y lo que
// se muestra en el itinerario. Exportada para pruebas.
export function rawWalkMeters(candidate: DestinationRouteSuggestion): number {
  const transferWalkMeters = candidate.legs
    .slice(1)
    .reduce((sum, leg) => sum + (leg.transferWalkFromPreviousLeg?.distanceMeters ?? 0), 0);

  return (
    candidate.originDistanceMeters + candidate.destinationStopDistanceMeters + transferWalkMeters
  );
}

// Coste temporal aproximado puerta a puerta: caminar + ir en bus + esperas de trasbordo. Solo se
// usa para desempatar candidatos con caminata equivalente. Exportada para pruebas.
export function tripCostSeconds(candidate: DestinationRouteSuggestion): number {
  return (
    rawWalkMeters(candidate) / WALKING_SPEED_MPS +
    candidate.approxDurationSeconds +
    candidate.transferCount * TRANSFER_WAIT_SECONDS
  );
}

// Descarta los itinerarios que exigen caminar más de lo razonable. Si no queda ninguno, devuelve
// la lista original: más vale ofrecer un viaje incómodo que decirle al usuario que no hay ruta.
function withinAcceptableWalk(candidates: DestinationRouteSuggestion[]): DestinationRouteSuggestion[] {
  const filtered = candidates.filter(
    (candidate) => rawWalkMeters(candidate) <= MAX_ACCEPTABLE_TOTAL_WALK_METERS
  );
  return filtered.length > 0 ? filtered : candidates;
}

// Compara dos candidatos: negativo si `a` es mejor. Criterios en orden:
// 1. Menor caminata total penalizada (caminar poco sigue mandando).
// 2. Ante caminata equivalente, menor tiempo puerta a puerta (lo que decide en la práctica).
// 3. Menos trasbordos.
// 4. Trazado más cercano al destino (criterio histórico).
function compareCandidates(a: DestinationRouteSuggestion, b: DestinationRouteSuggestion): number {
  const walkDiff = totalWalkMeters(a) - totalWalkMeters(b);
  if (Math.abs(walkDiff) > WALK_TIE_EPSILON_METERS) {
    return walkDiff;
  }
  const costDiff = tripCostSeconds(a) - tripCostSeconds(b);
  if (Math.abs(costDiff) > 60) {
    return costDiff;
  }
  if (a.transferCount !== b.transferCount) {
    return a.transferCount - b.transferCount;
  }
  return a.destinationDistanceMeters - b.destinationDistanceMeters;
}

// Elige el mejor candidato MINIMIZANDO la caminata total del viaje, con desempate por tiempo real.
export function pickBestCandidate(reachableCandidates: DestinationRouteSuggestion[]): DestinationRouteSuggestion | null {
  if (reachableCandidates.length === 0) {
    return null;
  }

  return withinAcceptableWalk(reachableCandidates).reduce((best, current) =>
    compareCandidates(current, best) < 0 ? current : best
  );
}

export async function suggestRouteForDestination(
  origin: TransportCoordinate,
  destination: TransportCoordinate,
  options: { maxDestinationDistanceMeters?: number } = {}
): Promise<DestinationRouteSuggestion | null> {
  const reachableCandidates = await buildReachableCandidates(origin, destination, options);
  return pickBestCandidate(reachableCandidates);
}

// Devuelve las mejores rutas alcanzables (mejor primero) para ofrecer alternativas. El primer
// elemento coincide con `suggestRouteForDestination`; el resto se ordena por MENOR caminata total
// y, ante empate, por cercanía del trazado al destino.
export async function suggestRoutesForDestination(
  origin: TransportCoordinate,
  destination: TransportCoordinate,
  options: { maxDestinationDistanceMeters?: number; limit?: number } = {}
): Promise<DestinationRouteSuggestion[]> {
  const reachableCandidates = await buildReachableCandidates(origin, destination, options);
  const best = pickBestCandidate(reachableCandidates);
  if (!best) {
    return [];
  }

  const others = withinAcceptableWalk(reachableCandidates).sort(compareCandidates);

  const limit = options.limit ?? 3;
  return oneOptionPerRoute([best, ...others]).slice(0, Math.max(1, limit));
}

// Varias combinaciones pueden empezar por la misma ruta (directa, o con distintos trasbordos). La
// pantalla identifica cada alternativa por esa ruta, así que se queda solo la primera (la mejor).
export function oneOptionPerRoute<T extends { route: { id: string } }>(candidates: T[]): T[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    if (seen.has(candidate.route.id)) {
      return false;
    }
    seen.add(candidate.route.id);
    return true;
  });
}

/**
 * Registra una búsqueda en dos sitios distintos:
 *  - el historial del usuario, en el dispositivo (es el único que la app puede leer y borrar);
 *  - Supabase, como registro anónimo de analítica. `passenger_id` es uuid y la app solo tiene el
 *    uid de Firebase, así que se envía siempre null.
 */
export async function recordSearchLog(input: SearchLogInput) {
  let route: TransportRoute | null = null;
  if (input.selectedRouteId) {
    route = transportGraphCache?.routes.find((candidate) => candidate.id === input.selectedRouteId) ?? null;
  }

  await addSearchHistoryEntry(input.passengerId ?? null, {
    mode: input.mode,
    originLat: input.origin?.latitude ?? null,
    originLng: input.origin?.longitude ?? null,
    destinationLat: input.destination?.latitude ?? null,
    destinationLng: input.destination?.longitude ?? null,
    destinationLabel: input.destinationLabel ?? null,
    selectedRouteId: input.selectedRouteId ?? null,
    routeName: route?.name ?? null,
    routeOrigin: route?.originTerminalName || null,
    routeDestination: route?.destinationTerminalName || null,
  });

  const client = supabase;
  if (!client) {
    return;
  }

  try {
    await client.from('search_logs').insert({
      passenger_id: null,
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

// ---------------------------------------------------------------------------
// Detección de transporte cercano (Modo ETA / Híbrido).
// ---------------------------------------------------------------------------

export interface NearbyRoute {
  route: TransportRoute;
  // Distancia (m) del trazado de la ruta a la ubicación del usuario.
  distanceMeters: number;
}

export interface NearbyTransportResult {
  // Punto objetivo del ETA AUTO-detectado: la parada de abordaje o la proyección sobre la ruta más
  // cercana. `null` cuando no hubo detección automática y el usuario debe elegir la ruta a mano.
  target: TransportCoordinate | null;
  // Parada de abordaje detectada (si el usuario está a ≤ stopRadius de una parada); null si el
  // objetivo es una proyección sobre el trazado de una ruta o si hace falta selección manual.
  stop: TransportStop | null;
  // true cuando el objetivo es una proyección sobre la polyline (no hay parada guardada cerca).
  isProjection: boolean;
  // Distancia (m) del usuario al objetivo; null cuando no hay objetivo automático.
  distanceMeters: number | null;
  // Rutas dentro de `routeRadius` (chips automáticos), más cercana primero.
  nearbyRoutes: NearbyRoute[];
  // Rutas dentro del radio ampliado `manualRadius` para el selector "Buscar manualmente",
  // más cercana primero. Puebla el selector cuando no hay rutas en el radio inmediato.
  areaRoutes: NearbyRoute[];
}

export interface FindNearbyTransportOptions {
  /** Radio (m) para considerar una parada como "de abordaje" directa. Default: 200. */
  stopRadius?: number;
  /** Radio (m) para proyectar sobre la ruta más cercana cuando no hay parada. Default: 400. */
  routeRadius?: number;
  /** Radio (m) del selector manual: rutas del área ofrecidas para elegir a mano. Default: 3000. */
  manualRadius?: number;
}

/**
 * Detecta el transporte cercano a la ubicación del usuario para el Modo ETA / Híbrido:
 * 1. Si hay una parada a ≤ `stopRadius` (200 m por defecto) → se usa esa parada como objetivo.
 * 2. Si no, pero una ruta pasa a ≤ `routeRadius` (400 m por defecto) → se proyecta la ubicación
 *    sobre esa polyline y el punto proyectado es el objetivo.
 * 3. Si no hay nada dentro del radio → devuelve `null` ("no hay rutas cerca de ti").
 *
 * `nearbyRoutes` siempre trae las rutas que pasan dentro de `routeRadius` (más cercana primero),
 * para poblar el selector de ruta del panel de ETA. `areaRoutes` trae las rutas dentro del radio
 * ampliado `manualRadius`, para el selector "Buscar manualmente" cuando no hay nada en el radio
 * inmediato.
 */
export async function findNearbyTransport(
  location: TransportCoordinate,
  options: FindNearbyTransportOptions = {}
): Promise<NearbyTransportResult | null> {
  const graph = await loadTransportGraph();
  if (graph.routes.length === 0) {
    return null;
  }

  const stopRadius = options.stopRadius ?? 200;
  const routeRadius = options.routeRadius ?? 400;
  const manualRadius = options.manualRadius ?? 3000;

  // Distancia del trazado de cada ruta a la ubicación del usuario (una sola pasada), más cercana
  // primero. De aquí se derivan las rutas del radio inmediato y las del radio ampliado.
  const routeDistances: NearbyRoute[] = graph.routes
    .map((route) => {
      const geometry = getRouteGeometry(route);
      const distanceMeters = geometry
        ? distanceToPolylineMeters(location, geometry)
        : Number.POSITIVE_INFINITY;
      return { route, distanceMeters };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);

  const nearbyRoutes = routeDistances.filter((candidate) => candidate.distanceMeters <= routeRadius);
  const areaRoutes = routeDistances.filter((candidate) => candidate.distanceMeters <= manualRadius);

  // Paso 1: parada más cercana (a partir de las paradas presentes en las rutas).
  const stopsById = new Map<string, TransportStop>();
  for (const routeStops of graph.routeStopsByRouteId.values()) {
    for (const routeStop of routeStops) {
      const stop = routeStop.stop;
      if (Number.isFinite(stop.lat) && Number.isFinite(stop.lng)) {
        stopsById.set(stop.id, stop);
      }
    }
  }

  let nearestStop: TransportStop | null = null;
  let nearestStopDistance = Number.POSITIVE_INFINITY;
  for (const stop of stopsById.values()) {
    const distance = haversineDistanceMeters(location, {
      latitude: Number(stop.lat),
      longitude: Number(stop.lng),
    });
    if (distance < nearestStopDistance) {
      nearestStopDistance = distance;
      nearestStop = stop;
    }
  }

  if (nearestStop && nearestStopDistance <= stopRadius) {
    // Rutas que pasan por esta parada: se priorizan en el selector; si no hay, se usan las cercanas.
    const stopId = nearestStop.id;
    const routesServingStop = graph.routes
      .filter((route) => (graph.routeStopsByRouteId.get(route.id) ?? []).some((rs) => rs.stopId === stopId))
      .map((route) => {
        const existing = nearbyRoutes.find((candidate) => candidate.route.id === route.id);
        if (existing) {
          return existing;
        }
        const geometry = getRouteGeometry(route);
        return {
          route,
          distanceMeters: geometry ? distanceToPolylineMeters(location, geometry) : Number.POSITIVE_INFINITY,
        };
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    return {
      target: { latitude: Number(nearestStop.lat), longitude: Number(nearestStop.lng) },
      stop: nearestStop,
      isProjection: false,
      distanceMeters: nearestStopDistance,
      nearbyRoutes: routesServingStop.length > 0 ? routesServingStop : nearbyRoutes,
      areaRoutes,
    };
  }

  // Paso 2: proyección sobre la ruta más cercana (si hay alguna dentro de `routeRadius`).
  const closestRoute = nearbyRoutes[0];
  if (closestRoute) {
    const geometry = getRouteGeometry(closestRoute.route);
    const projection = geometry ? nearestPointOnPolyline(location, geometry) : null;
    if (projection) {
      return {
        target: { latitude: projection.latitude, longitude: projection.longitude },
        stop: null,
        isProjection: true,
        distanceMeters: projection.distanceMeters,
        nearbyRoutes,
        areaRoutes,
      };
    }
  }

  // Paso 3: no hay parada ni ruta en el radio inmediato, pero sí rutas en el área ampliada →
  // se pide selección manual (el usuario elige una ruta del selector; el ETA se calculará a la
  // proyección de su ubicación sobre esa ruta).
  if (areaRoutes.length > 0) {
    return {
      target: null,
      stop: null,
      isProjection: false,
      distanceMeters: null,
      nearbyRoutes: [],
      areaRoutes,
    };
  }

  // Paso 4: no hay transporte en toda el área.
  return null;
}

// ---------------------------------------------------------------------------
// Paradas de abordaje cercanas (tarjetas del Modo ETA).
// ---------------------------------------------------------------------------

export interface NearbyBoardingOption {
  route: TransportRoute;
  // Parada REAL de esta ruta más cercana al usuario (parada de abordaje). null cuando no hay una
  // parada dentro del radio pero el TRAZADO de la ruta sí pasa cerca (se aborda sobre la ruta).
  stop: TransportStop | null;
  // Objetivo del ETA: la parada de abordaje, o la proyección sobre el trazado si no hay parada
  // cercana. El ETA mide bus → este punto.
  target: TransportCoordinate;
  // true cuando el objetivo es una proyección sobre el trazado (no una parada guardada).
  isProjection: boolean;
  // Distancia (m) del usuario al punto de abordaje. Ordena y etiqueta las tarjetas.
  distanceMeters: number;
  // Distancia (m) del usuario al trazado de la ruta (referencia; no se calcula ETA aquí).
  routeDistanceMeters: number;
}

export interface FindNearbyBoardingOptionsInput {
  /** Radio (m) máximo usuario→parada para considerar que puede abordar ahí. Default: 1000. */
  stopRadius?: number;
  /** Radio (m) máximo usuario→trazado para mostrar una ruta sin parada cercana. Default: 500. */
  routeRadius?: number;
  /** Máximo de tarjetas a devolver. Default: 6. */
  maxOptions?: number;
}

/**
 * Lista, sin calcular ETA, las rutas que el usuario puede tomar cerca de su ubicación.
 *
 * Una ruta aparece como tarjeta si cumple CUALQUIERA de estas condiciones:
 * - tiene una parada REAL dentro de `stopRadius` (esa parada es el punto de abordaje), o
 * - su TRAZADO pasa dentro de `routeRadius` (radio pequeño) aunque no haya una parada cerca: el
 *   punto de abordaje es la proyección de la ubicación sobre la ruta.
 *
 * El resultado se ordena por cercanía al punto de abordaje (más cerca primero). El cálculo del
 * tiempo de llegada del bus se difiere hasta que el usuario selecciona una tarjeta.
 */
/** Paradas de todas las rutas que coinciden con el texto, para ofrecerlas como destino. */
export async function searchStopPredictions(query: string) {
  const graph = await loadTransportGraph();
  const stops = Array.from(graph.routeStopsByRouteId.values()).flatMap((list) => list.map((item) => item.stop));
  return matchStops(query, stops, translate('system.busStop'));
}

/** En la última parada solo se baja: no sirve como punto de abordaje de ese sentido. */
export function boardableStops<T extends { stopOrder: number }>(routeStops: T[]): T[] {
  const last = Math.max(...routeStops.map((item) => item.stopOrder));
  return routeStops.filter((item) => item.stopOrder < last);
}

export async function findNearbyBoardingOptions(
  location: TransportCoordinate,
  options: FindNearbyBoardingOptionsInput = {}
): Promise<NearbyBoardingOption[]> {
  const graph = await loadTransportGraph();
  if (graph.routes.length === 0) {
    return [];
  }

  const stopRadius = options.stopRadius ?? 1000;
  const routeRadius = options.routeRadius ?? 500;
  const maxOptions = options.maxOptions ?? 6;

  const results: NearbyBoardingOption[] = [];

  for (const route of graph.routes) {
    const allStops = (graph.routeStopsByRouteId.get(route.id) ?? []).filter(
      (routeStop) => Number.isFinite(routeStop.stop.lat) && Number.isFinite(routeStop.stop.lng)
    );
    const routeStops = boardableStops(allStops);
    const finalStop = allStops.find((routeStop) => !routeStops.includes(routeStop))?.stop;
    const atEndOfLine = (point: TransportCoordinate) =>
      Boolean(finalStop) &&
      haversineDistanceMeters(point, { latitude: Number(finalStop!.lat), longitude: Number(finalStop!.lng) }) <=
        END_OF_LINE_METERS;

    // Parada de abordaje: la parada de ESTA ruta más cercana al usuario (si hay alguna con coords).
    let nearestStop: TransportStop | null = null;
    let nearestStopDistance = Number.POSITIVE_INFINITY;
    for (const routeStop of routeStops) {
      const distance = haversineDistanceMeters(location, {
        latitude: Number(routeStop.stop.lat),
        longitude: Number(routeStop.stop.lng),
      });
      if (distance < nearestStopDistance) {
        nearestStopDistance = distance;
        nearestStop = routeStop.stop;
      }
    }

    const geometry = getRouteGeometry(route);
    const routeDistanceMeters = geometry
      ? distanceToPolylineMeters(location, geometry)
      : Number.POSITIVE_INFINITY;

    if (nearestStop && nearestStopDistance <= stopRadius) {
      // Hay una parada guardada dentro del radio: se aborda ahí.
      results.push({
        route,
        stop: nearestStop,
        target: { latitude: Number(nearestStop.lat), longitude: Number(nearestStop.lng) },
        isProjection: false,
        distanceMeters: nearestStopDistance,
        routeDistanceMeters,
      });
      continue;
    }

    // Sin parada cercana, pero el trazado pasa dentro del radio pequeño: se aborda sobre la ruta.
    if (geometry && routeDistanceMeters <= routeRadius) {
      const projection = nearestPointOnPolyline(location, geometry);
      if (projection && !atEndOfLine(projection)) {
        results.push({
          route,
          stop: null,
          target: { latitude: projection.latitude, longitude: projection.longitude },
          isProjection: true,
          distanceMeters: projection.distanceMeters,
          routeDistanceMeters,
        });
      }
    }
  }

  return results
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, Math.max(1, maxOptions));
}

// ---------------------------------------------------------------------------
// Horarios de salida: schedules(id, route_id, direction, departure_times).
// ---------------------------------------------------------------------------

/**
 * Salidas por sentido de una ruta. Son horas de salida desde el origen de ese sentido, NO horas de
 * paso por cada parada. Lanza si no se pudo consultar, para distinguirlo de "no hay horarios".
 */
export async function getRouteSchedules(routeId: string): Promise<RouteSchedule[]> {
  const client = supabase;
  if (!client) throw new Error('schedules-unavailable');

  const { data, error } = await client
    .from('schedules')
    .select('id, direction, departure_times')
    .eq('route_id', routeId)
    .order('direction', { ascending: true });

  // 22P02: el id no es uuid (ruta del catálogo de Firestore); no tiene horarios en Supabase.
  if (error?.code === '22P02') return [];
  if (error) throw new Error(error.message);

  return (data ?? [])
    .map((row) => ({
      id: String(row.id),
      direction: String(row.direction ?? ''),
      departureTimes: normalizeDepartureTimes(row.departure_times),
    }))
    .filter((schedule) => schedule.departureTimes.length > 0);
}

/** Tarifas de una ruta por tramo (`stop_order` de subida y de bajada). */
export async function getRouteFares(routeId: string): Promise<RouteFare[]> {
  const client = supabase;
  if (!client) throw new Error('fares-unavailable');

  const { data, error } = await client
    .from('fares')
    .select('from_stop_seq, to_stop_seq, price_general')
    .eq('route_id', routeId);

  if (error?.code === '22P02') return [];
  if (error) throw new Error(error.message);

  return (data ?? [])
    .filter((row) => row.price_general !== null)
    .map((row) => ({
      fromSeq: Number(row.from_stop_seq),
      toSeq: Number(row.to_stop_seq),
      general: Number(row.price_general),
    }));
}

export interface NearestStop {
  name: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  routeNames: string[];
}

/** La parada donde se puede subir más cercana, sin límite de distancia. */
export async function findNearestStop(location: TransportCoordinate): Promise<NearestStop | null> {
  const graph = await loadTransportGraph();
  let nearest: NearestStop | null = null;

  for (const route of graph.routes) {
    for (const { stop } of boardableStops(graph.routeStopsByRouteId.get(route.id) ?? [])) {
      const latitude = Number(stop.lat);
      const longitude = Number(stop.lng);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
      const distanceMeters = haversineDistanceMeters(location, { latitude, longitude });

      if (nearest && stop.name === nearest.name) {
        if (!nearest.routeNames.includes(route.name)) nearest.routeNames.push(route.name);
      } else if (!nearest || distanceMeters < nearest.distanceMeters) {
        nearest = { name: stop.name, latitude, longitude, distanceMeters, routeNames: [route.name] };
      }
    }
  }

  return nearest;
}
