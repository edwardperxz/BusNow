import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildCandidatesFromGraph,
  pickBestCandidate,
  totalWalkMeters,
} from '../supabaseTransport';
import type { TransportGraph, TransportRoute, TransportRouteStop } from '../supabaseTransport';
import { buildBusTrace } from '../../features/map/utils/busTrace';

// Prueba de CADENA COMPLETA (sin red): reproduce el flujo real de la app
//   selección de ruta (buildCandidatesFromGraph → pickBestCandidate)
//   → armado del tramo de trazo como en `applyDestinationSuggestion` (slice hasta destIndex + 2)
//   → recorte del trazo (`buildBusTrace`)
// y verifica que el trazo del bus TERMINA en la parada de bajada elegida, no en un punto suelto ni
// antes de la parada. Es la evidencia de que "engancha el trazo hasta la parada en la que debe bajarse".

function routeStop(id: string, lat: number, lng: number, order: number): TransportRouteStop {
  return {
    routeId: 'r1',
    stopId: id,
    stopOrder: order,
    stop: { id, name: id.toUpperCase(), type: 'stop', has_shelter: false, global_index: order, lat, lng },
  };
}

// Recorrido recto oeste→este a lat 8.43, una parada cada ~0.01° de longitud (~1.1 km).
const ROUTE_STOPS: TransportRouteStop[] = [
  routeStop('s0', 8.43, -82.44, 0),
  routeStop('s1', 8.43, -82.43, 1),
  routeStop('s2', 8.43, -82.42, 2),
  routeStop('s3', 8.43, -82.41, 3),
  routeStop('s4', 8.43, -82.40, 4),
];

const ROUTE: TransportRoute = {
  id: 'r1',
  name: 'R1',
  origin: 's0',
  destination: 's4',
  polyline: null,
  originTerminalName: 'Terminal A',
  destinationTerminalName: 'Terminal B',
};

const GRAPH: TransportGraph = {
  terminalsById: new Map(),
  routes: [ROUTE],
  routeStopsByRouteId: new Map([['r1', ROUTE_STOPS]]),
  segmentsByRouteId: new Map(),
};

const MAX_ALIGHT_WALK = 400;

// Replica el armado del tramo de trazo de `applyDestinationSuggestion` en MapSection: desde el
// abordaje hasta una parada MÁS ALLÁ de la de bajada (destIndex + 2), sin OSRM (línea entre paradas,
// que es exactamente el fallback de `useRoadRouteCoordinates` cuando no hay carretera/polyline).
function buildTraceCoordinatesFrom(suggestion: ReturnType<typeof pickBestCandidate>) {
  const s = suggestion!;
  const originIndex = s.routeStops.findIndex((item) => item.stopId === s.originStop.id);
  const destIndex = s.routeStops.findIndex((item) => item.stopId === s.destinationStop.id);
  return s.routeStops
    .slice(originIndex, Math.min(destIndex + 2, s.routeStops.length))
    .map((item) => item.stop)
    .filter((stop) => Number.isFinite(Number(stop.lat)) && Number.isFinite(Number(stop.lng)))
    .map((stop) => ({ latitude: Number(stop.lat), longitude: Number(stop.lng) }));
}

test('cadena completa: el trazo del bus TERMINA en la parada de bajada, pasada la proyección del destino', () => {
  const origin = { latitude: 8.431, longitude: -82.44 };
  // Destino cerca de la parada s3 (-82.41) pero un poco ANTES (proyecta ~-82.412) y al sur.
  const destination = { latitude: 8.4285, longitude: -82.412 };

  const candidates = buildCandidatesFromGraph(GRAPH, origin, destination, 4000);
  const best = pickBestCandidate(candidates);

  assert.ok(best, 'debe existir una sugerencia de ruta');
  // El servicio elige s3 como parada de bajada (la más cercana al destino, a ~277 m ≤ 400).
  assert.equal(best!.destinationStop.id, 's3');

  const traceCoords = buildTraceCoordinatesFrom(best);
  const trace = buildBusTrace(traceCoords, destination, best!.destinationStop, MAX_ALIGHT_WALK);
  const end = trace[trace.length - 1];

  // El fin del trazo coincide con la PARADA de bajada s3 (8.43, -82.41).
  assert.ok(
    Math.abs(end.latitude - 8.43) < 1e-4 && Math.abs(end.longitude - -82.41) < 1e-4,
    `fin del trazo = ${end.latitude},${end.longitude}; se esperaba la parada s3 (8.43,-82.41)`
  );
  // Y queda al este de donde proyecta el destino (~-82.412): el trazo se EXTIENDE hasta la parada,
  // no se corta antes en la proyección del destino.
  assert.ok(end.longitude > -82.412, 'el trazo debe llegar hasta la parada, pasada la proyección del destino');
});

test('abordaje: elige la parada MÁS CERCANA al usuario aunque quede ligeramente "detrás" del rumbo al destino', () => {
  // Usuario entre s1 (-82.43) y s2 (-82.42), un poco más cerca de s1, que queda al OESTE (detrás
  // respecto al rumbo este hacia el destino). El abordaje debe ser s1 (la más cercana), no s2.
  const origin = { latitude: 8.43, longitude: -82.4255 };
  const destination = { latitude: 8.43, longitude: -82.412 }; // cerca de s3

  const candidates = buildCandidatesFromGraph(GRAPH, origin, destination, 4000);
  const best = pickBestCandidate(candidates);

  assert.ok(best, 'debe existir una sugerencia de ruta');
  assert.equal(best!.originStop.id, 's1', 'debe abordar en la parada más cercana (s1), no saltarla');
  assert.ok(
    best!.routeStops.findIndex((s) => s.stopId === best!.originStop.id) <
      best!.routeStops.findIndex((s) => s.stopId === best!.destinationStop.id),
    'el abordaje debe preceder a la bajada en el recorrido'
  );
});

test('entre rutas: se prefiere la que MINIMIZA la caminata total; caminar no es obligatorio', () => {
  // Dos rutas verticales (sur→norte) hacia el mismo destino, distinto corredor:
  //  - Ruta P pasa POR la ubicación del usuario y POR el destino → viaje SIN caminata (total ~0).
  //  - Ruta Q corre en paralelo ~550 m al este → obliga a caminar al abordaje y al final.
  // Debe ganar P: si existe una ruta que no obliga a caminar, esa se ofrece.
  const stopFor = (routeId: string, id: string, lat: number, lng: number, order: number): TransportRouteStop => ({
    routeId,
    stopId: id,
    stopOrder: order,
    stop: { id, name: id.toUpperCase(), type: 'stop', has_shelter: false, global_index: order, lat, lng },
  });

  const ROUTE_P: TransportRoute = { ...ROUTE, id: 'P', name: 'P' };
  const ROUTE_Q: TransportRoute = { ...ROUTE, id: 'Q', name: 'Q' };

  const P_STOPS = [
    stopFor('P', 'p0', 8.43, -82.4, 0), // sobre el usuario
    stopFor('P', 'p1', 8.44, -82.4, 1),
    stopFor('P', 'p2', 8.45, -82.4, 2), // sobre el destino
  ];
  const Q_STOPS = [
    stopFor('Q', 'q0', 8.43, -82.395, 0), // ~550 m al este del usuario
    stopFor('Q', 'q1', 8.44, -82.395, 1),
    stopFor('Q', 'q2', 8.45, -82.395, 2), // ~550 m al este del destino
  ];

  const graph: TransportGraph = {
    terminalsById: new Map(),
    routes: [ROUTE_Q, ROUTE_P], // Q primero para descartar sesgo por orden de iteración
    routeStopsByRouteId: new Map([
      ['P', P_STOPS],
      ['Q', Q_STOPS],
    ]),
    segmentsByRouteId: new Map(),
  };

  const origin = { latitude: 8.43, longitude: -82.4 };
  const destination = { latitude: 8.45, longitude: -82.4 };

  const candidates = buildCandidatesFromGraph(graph, origin, destination, 4000);
  const best = pickBestCandidate(candidates);

  assert.ok(best, 'debe existir una sugerencia de ruta');
  assert.equal(best!.route.id, 'P', 'debe preferir la ruta que no obliga a caminar');
  // Y el viaje elegido efectivamente no requiere caminata apreciable (abordaje y bajada ~sobre los puntos).
  assert.ok(totalWalkMeters(best!) < 50, `caminata total debería ser ~0, fue ${totalWalkMeters(best!)}`);
});

test('cadena completa: destino que se DESVÍA de la ruta → el trazo llega igualmente a una parada real', () => {
  const origin = { latitude: 8.431, longitude: -82.44 };
  // Destino muy al sur de la ruta (se desvía ~1.6 km); la bajada debe ser una parada, no un punto suelto.
  const destination = { latitude: 8.415, longitude: -82.415 };

  const candidates = buildCandidatesFromGraph(GRAPH, origin, destination, 4000);
  const best = pickBestCandidate(candidates);

  assert.ok(best, 'debe existir una sugerencia de ruta');

  const traceCoords = buildTraceCoordinatesFrom(best);
  const trace = buildBusTrace(traceCoords, destination, best!.destinationStop, MAX_ALIGHT_WALK);
  const end = trace[trace.length - 1];

  // El fin del trazo coincide EXACTAMENTE con las coordenadas de la parada de bajada elegida.
  assert.ok(
    Math.abs(end.latitude - Number(best!.destinationStop.lat)) < 1e-4 &&
      Math.abs(end.longitude - Number(best!.destinationStop.lng)) < 1e-4,
    `fin del trazo = ${end.latitude},${end.longitude}; se esperaba la parada ${best!.destinationStop.id}`
  );
});
