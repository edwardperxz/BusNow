import test from 'node:test';
import assert from 'node:assert/strict';

import { buildTripPlan } from '../buildTripPlan';
import { isBusLeg } from '../types';
import type {
  DestinationRouteSuggestion,
  RouteLeg,
  TransportRoute,
  TransportRouteStop,
  TransportStop,
} from '../../../../services/supabaseTransport';

// El itinerario es el contrato entre el planificador y todo lo que ve el usuario (trazado, tarjeta
// y selección de tramos). Estas pruebas fijan CUÁNDO nace cada tramo a pie, para que una caminata
// fantasma o una caminata que falta se detecten aquí y no en el mapa.

const LABELS = { origin: 'Tu ubicación', destination: 'Destino', alightPoint: 'Bájate aquí' };

function stop(id: string, lat: number, lng: number): TransportStop {
  return { id, name: id.toUpperCase(), type: 'stop', has_shelter: false, global_index: 0, lat, lng };
}

function route(id: string): TransportRoute {
  return {
    id,
    name: `Ruta ${id}`,
    origin: 'o',
    destination: 'd',
    polyline: null,
    originTerminalName: 'A',
    destinationTerminalName: 'B',
  };
}

function routeStops(routeId: string, stops: TransportStop[]): TransportRouteStop[] {
  return stops.map((item, index) => ({ routeId, stopId: item.id, stopOrder: index, stop: item }));
}

function busLeg(
  routeId: string,
  stops: TransportStop[],
  transferWalk?: RouteLeg['transferWalkFromPreviousLeg']
): RouteLeg {
  return {
    route: route(routeId),
    routeStops: routeStops(routeId, stops),
    originStop: stops[0],
    destinationStop: stops[stops.length - 1],
    stopsOnPath: stops,
    approxDistanceMeters: 3000,
    approxDurationSeconds: 600,
    transferWalkFromPreviousLeg: transferWalk ?? null,
  };
}

function suggestionFrom(
  legs: RouteLeg[],
  overrides: Partial<DestinationRouteSuggestion> = {}
): DestinationRouteSuggestion {
  const first = legs[0];
  const last = legs[legs.length - 1];
  return {
    legs,
    transferCount: legs.length - 1,
    route: first.route,
    originStop: first.originStop,
    destinationStop: last.destinationStop,
    routeStops: last.routeStops,
    stopsOnPath: last.stopsOnPath,
    originDistanceMeters: 0,
    destinationDistanceMeters: 0,
    destinationStopDistanceMeters: 0,
    alightPoint: null,
    approxDistanceMeters: 3000,
    approxDurationSeconds: 600 * legs.length,
    explanation: '',
    ...overrides,
  };
}

test('viaje directo con el usuario sobre la parada y el destino junto a la bajada: un solo tramo de bus', () => {
  const board = stop('s0', 8.43, -82.44);
  const alight = stop('s2', 8.43, -82.42);
  const plan = buildTripPlan({
    suggestion: suggestionFrom([busLeg('r1', [board, stop('s1', 8.43, -82.43), alight])]),
    origin: { latitude: 8.43, longitude: -82.44 },
    destination: { latitude: 8.43, longitude: -82.42 },
    labels: LABELS,
  });

  assert.equal(plan.legs.length, 1);
  assert.equal(plan.legs[0].kind, 'bus');
  assert.equal(plan.legs[0].id, '0:bus');
  assert.equal(plan.totalWalkMeters, 0);
  assert.equal(plan.transferCount, 0);
  assert.equal(plan.busLegCount, 1);
  // El tramo abarca las 3 paradas del recorrido, abordaje y bajada incluidas.
  assert.ok(isBusLeg(plan.legs[0]) && plan.legs[0].stopCount === 3);
  assert.ok(isBusLeg(plan.legs[0]) && plan.legs[0].isLastBusLeg);
});

test('viaje directo lejos de la parada y del destino: caminata inicial + bus + caminata final', () => {
  const board = stop('s0', 8.43, -82.44);
  const alight = stop('s2', 8.43, -82.42);
  const plan = buildTripPlan({
    // ~450 m al sur de la parada de abordaje.
    suggestion: suggestionFrom([busLeg('r1', [board, alight])], {
      destinationStopDistanceMeters: 300,
    }),
    origin: { latitude: 8.426, longitude: -82.44 },
    destination: { latitude: 8.4327, longitude: -82.42 },
    labels: LABELS,
  });

  assert.deepEqual(
    plan.legs.map((leg) => leg.role),
    ['originWalk', 'bus', 'finalWalk']
  );
  assert.deepEqual(
    plan.legs.map((leg) => leg.id),
    ['0:originWalk', '1:bus', '2:finalWalk']
  );
  assert.deepEqual(
    plan.legs.map((leg) => leg.order),
    [1, 2, 3]
  );
  // La caminata inicial se mide contra la parada real; la final la da el planificador.
  assert.ok(plan.legs[0].distanceMeters > 400 && plan.legs[0].distanceMeters < 500);
  assert.equal(plan.legs[2].distanceMeters, 300);
  assert.equal(plan.totalWalkMeters, plan.legs[0].distanceMeters + 300);
  // Los extremos encadenan: la caminata inicial termina donde empieza el bus.
  assert.equal(plan.legs[0].to.stopId, 's0');
  assert.equal(plan.legs[1].from.stopId, 's0');
  assert.equal(plan.legs[2].to.kind, 'destination');
});

test('un trasbordo en la MISMA parada: no se inventa una caminata entre buses', () => {
  const shared = stop('sx', 8.44, -82.43);
  const legs = [
    busLeg('r1', [stop('s0', 8.43, -82.44), shared]),
    busLeg('r2', [shared, stop('s9', 8.45, -82.41)]),
  ];
  const plan = buildTripPlan({
    suggestion: suggestionFrom(legs),
    origin: { latitude: 8.43, longitude: -82.44 },
    destination: { latitude: 8.45, longitude: -82.41 },
    labels: LABELS,
  });

  assert.deepEqual(
    plan.legs.map((leg) => leg.role),
    ['bus', 'bus']
  );
  assert.equal(plan.totalWalkMeters, 0);
  assert.equal(plan.transferCount, 1);
  assert.ok(isBusLeg(plan.legs[0]) && !plan.legs[0].isLastBusLeg);
  assert.ok(isBusLeg(plan.legs[1]) && plan.legs[1].isLastBusLeg && plan.legs[1].busIndex === 1);
});

test('dos trasbordos con caminata: 7 tramos alternos, ids correlativos y caminata total sumada', () => {
  const a0 = stop('a0', 8.43, -82.44);
  const a1 = stop('a1', 8.44, -82.43);
  const b0 = stop('b0', 8.4402, -82.4298);
  const b1 = stop('b1', 8.45, -82.42);
  const c0 = stop('c0', 8.4502, -82.4198);
  const c1 = stop('c1', 8.46, -82.41);

  const legs = [
    busLeg('r1', [a0, a1]),
    busLeg('r2', [b0, b1], { fromStop: a1, toStop: b0, distanceMeters: 120, durationSeconds: 86 }),
    busLeg('r3', [c0, c1], { fromStop: b1, toStop: c0, distanceMeters: 180, durationSeconds: 129 }),
  ];

  const plan = buildTripPlan({
    suggestion: suggestionFrom(legs, { destinationStopDistanceMeters: 250 }),
    origin: { latitude: 8.425, longitude: -82.44 },
    destination: { latitude: 8.4622, longitude: -82.41 },
    labels: LABELS,
  });

  assert.deepEqual(
    plan.legs.map((leg) => leg.role),
    ['originWalk', 'bus', 'transferWalk', 'bus', 'transferWalk', 'bus', 'finalWalk']
  );
  assert.deepEqual(
    plan.legs.map((leg) => leg.index),
    [0, 1, 2, 3, 4, 5, 6]
  );
  assert.deepEqual(
    plan.legs.map((leg) => leg.id),
    ['0:originWalk', '1:bus', '2:transferWalk', '3:bus', '4:transferWalk', '5:bus', '6:finalWalk']
  );
  assert.equal(plan.busLegCount, 3);
  assert.equal(plan.transferCount, 2);
  assert.equal(new Set(plan.legs.map((leg) => leg.id)).size, plan.legs.length);

  const walkSum = plan.legs
    .filter((leg) => leg.kind === 'walk')
    .reduce((acc, leg) => acc + leg.distanceMeters, 0);
  assert.equal(plan.totalWalkMeters, walkSum);
  // Las caminatas de trasbordo son las que dio el planificador, sin recalcular.
  assert.equal(plan.legs[2].distanceMeters, 120);
  assert.equal(plan.legs[4].distanceMeters, 180);
  assert.equal(plan.legs[6].distanceMeters, 250);
});

test('bajada sobre el trazado sin parada formal: la caminata final arranca en el alightPoint', () => {
  const board = stop('s0', 8.43, -82.44);
  // Parada de bajada lejos del destino, pero la ruta pasa junto a él: la bajada real es el punto.
  const alight = stop('s2', 8.43, -82.42);
  const alightPoint = { latitude: 8.4305, longitude: -82.4255 };

  const plan = buildTripPlan({
    suggestion: suggestionFrom([busLeg('r1', [board, alight])], {
      alightPoint,
      destinationStopDistanceMeters: 900,
    }),
    origin: { latitude: 8.43, longitude: -82.44 },
    destination: { latitude: 8.4325, longitude: -82.4255 },
    labels: LABELS,
  });

  assert.deepEqual(
    plan.legs.map((leg) => leg.role),
    ['bus', 'finalWalk']
  );
  const bus = plan.legs[0];
  assert.ok(isBusLeg(bus));
  assert.equal(bus.to.kind, 'alightPoint');
  assert.equal(bus.to.label, LABELS.alightPoint);
  // La caminata final se mide desde el punto de bajada real, no desde la parada lejana.
  assert.equal(plan.legs[1].from.coordinate.longitude, alightPoint.longitude);
  assert.ok(plan.legs[1].distanceMeters < 300, `esperaba una caminata corta, fue ${plan.legs[1].distanceMeters}`);
});
