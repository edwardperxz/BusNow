import test from 'node:test';
import assert from 'node:assert/strict';

import { selectBusTowardStop, countStopsBetween } from '../selectBus';
import { projectOntoPolyline } from '../../../../utils/geo';
import type { BusLocation } from '../../../../services/firebaseBusTracking';

// Trazado recto de oeste a este a lo largo de la misma latitud (orden origen→destino).
const ROUTE = [
  { latitude: 8.4, longitude: -82.45 },
  { latitude: 8.4, longitude: -82.44 },
  { latitude: 8.4, longitude: -82.43 },
  { latitude: 8.4, longitude: -82.42 },
];

// Parada de abordaje en medio del trazado.
const BOARDING = { latitude: 8.4, longitude: -82.435 };

const NOW = 1_000_000_000_000;

function bus(partial: Partial<BusLocation> & { busId: string; latitude: number; longitude: number }): BusLocation {
  return {
    updatedAt: NOW,
    status: 'active',
    ...partial,
  };
}

test('projectOntoPolyline reports increasing alongMeters toward the end of the route', () => {
  const nearStart = projectOntoPolyline({ latitude: 8.4, longitude: -82.449 }, ROUTE);
  const nearEnd = projectOntoPolyline({ latitude: 8.4, longitude: -82.421 }, ROUTE);
  assert.ok(nearStart);
  assert.ok(nearEnd);
  assert.ok(nearEnd!.alongMeters > nearStart!.alongMeters);
});

test('selecciona el bus que va por detrás y más cerca de la parada', () => {
  const buses = [
    bus({ busId: 'far-behind', latitude: 8.4, longitude: -82.448 }),
    bus({ busId: 'just-behind', latitude: 8.4, longitude: -82.437 }),
    bus({ busId: 'past-stop', latitude: 8.4, longitude: -82.425 }),
  ];

  const result = selectBusTowardStop({ buses, boardingStop: BOARDING, routeCoordinates: ROUTE, now: NOW });
  assert.ok(result);
  assert.equal(result!.busId, 'just-behind');
  assert.equal(result!.approaching, true);
});

test('si todos rebasaron la parada, devuelve el más cercano con approaching=false', () => {
  const buses = [
    bus({ busId: 'past-1', latitude: 8.4, longitude: -82.428 }),
    bus({ busId: 'past-2-closest', latitude: 8.4, longitude: -82.433 }),
  ];

  const result = selectBusTowardStop({ buses, boardingStop: BOARDING, routeCoordinates: ROUTE, now: NOW });
  assert.ok(result);
  assert.equal(result!.busId, 'past-2-closest');
  assert.equal(result!.approaching, false);
});

test('descarta buses obsoletos (reporte más antiguo que maxAgeMs)', () => {
  const buses = [
    bus({ busId: 'stale', latitude: 8.4, longitude: -82.437, updatedAt: NOW - 5 * 60_000 }),
  ];

  const result = selectBusTowardStop({ buses, boardingStop: BOARDING, routeCoordinates: ROUTE, now: NOW });
  assert.equal(result, null);
});

test('descarta buses inactivos', () => {
  const buses = [
    bus({ busId: 'inactive', latitude: 8.4, longitude: -82.437, status: 'inactive' }),
  ];

  const result = selectBusTowardStop({ buses, boardingStop: BOARDING, routeCoordinates: ROUTE, now: NOW });
  assert.equal(result, null);
});

test('sin buses devuelve null', () => {
  const result = selectBusTowardStop({ buses: [], boardingStop: BOARDING, routeCoordinates: ROUTE, now: NOW });
  assert.equal(result, null);
});

test('un bus estático (static-*) no se descarta aunque su updatedAt sea antiguo', () => {
  const buses = [
    bus({ busId: 'static-r-01', latitude: 8.4, longitude: -82.45, updatedAt: NOW - 60 * 60_000 }),
  ];

  const result = selectBusTowardStop({ buses, boardingStop: BOARDING, routeCoordinates: ROUTE, now: NOW });
  assert.ok(result);
  assert.equal(result!.busId, 'static-r-01');
  assert.equal(result!.approaching, true);
});

// --- countStopsBetween ------------------------------------------------------

const STOPS = [
  { latitude: 8.4, longitude: -82.448 }, // antes del bus
  { latitude: 8.4, longitude: -82.443 }, // entre bus y parada
  { latitude: 8.4, longitude: -82.44 },  // entre bus y parada
  { latitude: 8.4, longitude: -82.435 }, // la propia parada de abordaje
  { latitude: 8.4, longitude: -82.425 }, // después de la parada
];

test('countStopsBetween solo cuenta las paradas entre el bus y la de abordaje', () => {
  const count = countStopsBetween({
    stops: STOPS,
    busLocation: { latitude: 8.4, longitude: -82.445 },
    boardingStop: BOARDING,
    routeCoordinates: ROUTE,
  });
  // Ni la que quedó atrás, ni la de abordaje, ni la posterior: solo las dos intermedias.
  assert.equal(count, 2);
});

test('countStopsBetween devuelve 0 si el bus ya rebasó la parada', () => {
  const count = countStopsBetween({
    stops: STOPS,
    busLocation: { latitude: 8.4, longitude: -82.425 },
    boardingStop: BOARDING,
    routeCoordinates: ROUTE,
  });
  assert.equal(count, 0);
});

test('countStopsBetween devuelve 0 sin trazado utilizable (nunca infla el ETA a ciegas)', () => {
  assert.equal(
    countStopsBetween({
      stops: STOPS,
      busLocation: { latitude: 8.4, longitude: -82.445 },
      boardingStop: BOARDING,
      routeCoordinates: [],
    }),
    0
  );
  assert.equal(
    countStopsBetween({
      stops: [],
      busLocation: { latitude: 8.4, longitude: -82.445 },
      boardingStop: BOARDING,
      routeCoordinates: ROUTE,
    }),
    0
  );
});
