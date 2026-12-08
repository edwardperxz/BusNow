import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildTransferCandidatesFromGraph,
  pickBestCandidate,
  totalWalkMeters,
  oneOptionPerRoute,
} from '../supabaseTransport';
import type { TransportGraph, TransportRoute, TransportRouteStop } from '../supabaseTransport';

// Prueba de caracterización del generador de trasbordos: cubre el caso original (misma parada,
// 1 trasbordo), el nuevo caso de caminata entre paradas distintas (≤ 250 m) y el encadenamiento de
// 2 trasbordos (3 tramos de bus).

function stopFor(routeId: string, id: string, lat: number, lng: number, order: number): TransportRouteStop {
  return {
    routeId,
    stopId: id,
    stopOrder: order,
    stop: { id, name: id.toUpperCase(), type: 'stop', has_shelter: false, global_index: order, lat, lng },
  };
}

function routeFor(id: string): TransportRoute {
  return {
    id,
    name: id,
    origin: '',
    destination: '',
    polyline: null,
    originTerminalName: '',
    destinationTerminalName: '',
  };
}

test('trasbordo en la MISMA parada (mismo stopId): sigue detectándose, distancia de caminata 0', () => {
  const A_STOPS = [
    stopFor('A', 'a0', 8.43, -82.44, 0),
    stopFor('A', 'a1', 8.43, -82.43, 1), // parada compartida con B
  ];
  const B_STOPS = [
    stopFor('B', 'a1', 8.43, -82.43, 0), // misma parada que a1 de A
    stopFor('B', 'b1', 8.43, -82.42, 1),
  ];

  const graph: TransportGraph = {
    terminalsById: new Map(),
    routes: [routeFor('A'), routeFor('B')],
    routeStopsByRouteId: new Map([
      ['A', A_STOPS],
      ['B', B_STOPS],
    ]),
    segmentsByRouteId: new Map(),
  };

  const origin = { latitude: 8.43, longitude: -82.44 };
  const destination = { latitude: 8.43, longitude: -82.42 };

  const candidates = buildTransferCandidatesFromGraph(graph, origin, destination, 4000);
  const best = pickBestCandidate(candidates);

  assert.ok(best, 'debe existir un candidato con trasbordo');
  assert.equal(best!.transferCount, 1);
  assert.equal(best!.legs[1].transferWalkFromPreviousLeg, undefined);
});

test('trasbordo CAMINANDO entre paradas distintas de rutas distintas (≤ 250 m)', () => {
  const A_STOPS = [
    stopFor('A', 'a0', 8.43, -82.44, 0),
    stopFor('A', 'a1', 8.43, -82.43, 1), // parada de bajada de A
  ];
  // b0 está ~180 m al norte de a1 (0.0016° lat ~ 178 m): dentro del radio de 250 m, pero NO es la
  // misma parada.
  const B_STOPS = [
    stopFor('B', 'b0', 8.4316, -82.43, 0),
    stopFor('B', 'b1', 8.4316, -82.42, 1),
  ];

  const graph: TransportGraph = {
    terminalsById: new Map(),
    routes: [routeFor('A'), routeFor('B')],
    routeStopsByRouteId: new Map([
      ['A', A_STOPS],
      ['B', B_STOPS],
    ]),
    segmentsByRouteId: new Map(),
  };

  const origin = { latitude: 8.43, longitude: -82.44 };
  const destination = { latitude: 8.4316, longitude: -82.42 };

  const candidates = buildTransferCandidatesFromGraph(graph, origin, destination, 4000);
  const best = pickBestCandidate(candidates);

  assert.ok(best, 'debe existir un candidato con trasbordo caminado');
  assert.equal(best!.transferCount, 1);
  assert.ok(best!.legs[1].transferWalkFromPreviousLeg, 'el segundo tramo debe traer la caminata de trasbordo');
  assert.ok(best!.legs[1].transferWalkFromPreviousLeg!.distanceMeters <= 250);
  assert.ok(
    totalWalkMeters(best!) >= best!.legs[1].transferWalkFromPreviousLeg!.distanceMeters,
    'la caminata de trasbordo debe sumar a la caminata total'
  );
});

test('NO genera trasbordo si la parada más cercana de la otra ruta queda a más de 250 m', () => {
  const A_STOPS = [
    stopFor('A', 'a0', 8.43, -82.44, 0),
    stopFor('A', 'a1', 8.43, -82.43, 1),
  ];
  // b0 está a ~550 m de a1: fuera del radio de trasbordo caminado.
  const B_STOPS = [
    stopFor('B', 'b0', 8.435, -82.43, 0),
    stopFor('B', 'b1', 8.435, -82.42, 1),
  ];

  const graph: TransportGraph = {
    terminalsById: new Map(),
    routes: [routeFor('A'), routeFor('B')],
    routeStopsByRouteId: new Map([
      ['A', A_STOPS],
      ['B', B_STOPS],
    ]),
    segmentsByRouteId: new Map(),
  };

  const origin = { latitude: 8.43, longitude: -82.44 };
  const destination = { latitude: 8.435, longitude: -82.42 };

  const candidates = buildTransferCandidatesFromGraph(graph, origin, destination, 4000);
  assert.equal(candidates.length, 0, 'no debe haber candidatos de trasbordo fuera del radio de 250 m');
});

test('encadena 2 trasbordos (3 tramos de bus) cuando hace falta para llegar al destino', () => {
  const A_STOPS = [
    stopFor('A', 'a0', 8.43, -82.44, 0),
    stopFor('A', 'a1', 8.43, -82.43, 1),
  ];
  const B_STOPS = [
    stopFor('B', 'a1', 8.43, -82.43, 0), // misma parada que a1
    stopFor('B', 'b1', 8.43, -82.42, 1),
  ];
  const C_STOPS = [
    stopFor('C', 'b1', 8.43, -82.42, 0), // misma parada que b1
    stopFor('C', 'c1', 8.43, -82.41, 1), // destino final
  ];

  const graph: TransportGraph = {
    terminalsById: new Map(),
    routes: [routeFor('A'), routeFor('B'), routeFor('C')],
    routeStopsByRouteId: new Map([
      ['A', A_STOPS],
      ['B', B_STOPS],
      ['C', C_STOPS],
    ]),
    segmentsByRouteId: new Map(),
  };

  const origin = { latitude: 8.43, longitude: -82.44 };
  const destination = { latitude: 8.43, longitude: -82.41 };

  const candidates = buildTransferCandidatesFromGraph(graph, origin, destination, 4000);
  const twoTransferCandidate = candidates.find((c) => c.transferCount === 2);

  assert.ok(twoTransferCandidate, 'debe existir un candidato con 2 trasbordos (3 tramos)');
  assert.equal(twoTransferCandidate!.legs.length, 3);
  assert.equal(twoTransferCandidate!.destinationStop.id, 'c1');
});

test('no se aborda en la última parada de un sentido', async () => {
  const { boardableStops } = await import('../supabaseTransport');
  const stops = [{ stopOrder: 1 }, { stopOrder: 3 }, { stopOrder: 2 }];
  assert.deepEqual(boardableStops(stops).map((stop) => stop.stopOrder), [1, 2]);
});

test('un tramo sin medición se estima a velocidad interurbana', async () => {
  const { estimateSegmentSeconds } = await import('../supabaseTransport');
  // ~39 km en 22 tramos, como David - Boquete: entre 50 y 80 minutos.
  const minutes = (22 * estimateSegmentSeconds(39000 / 22)) / 60;
  assert.ok(minutes > 50 && minutes < 80, `${minutes} min`);
});

test('una ruta sin terminal se nombra por sus paradas extremas', async () => {
  const { routeEndNames } = await import('../supabaseTransport');
  const stops = [
    { stopOrder: 2, stop: { name: 'Mini Super Don Mauro' } },
    { stopOrder: 1, stop: { name: 'Terminal de David' } },
  ];
  assert.deepEqual(routeEndNames('Terminal de David', undefined, stops), {
    originTerminalName: 'Terminal de David',
    destinationTerminalName: 'Mini Super Don Mauro',
  });
});

test('las alternativas no repiten la ruta de partida y conservan la mejor', () => {
  const options = [
    { route: { id: 'a' }, nombre: 'mejor' },
    { route: { id: 'b' }, nombre: 'otra' },
    { route: { id: 'a' }, nombre: 'a con trasbordo' },
    { route: { id: 'b' }, nombre: 'b con trasbordo' },
  ];
  assert.deepEqual(oneOptionPerRoute(options).map((option) => option.nombre), ['mejor', 'otra']);
});
