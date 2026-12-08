import test from 'node:test';
import assert from 'node:assert/strict';

import { busesOnPath, estimateArrival, pathLength } from '../simulation';

// ~11 km en línea recta hacia el norte.
const path = [
  { latitude: 8.4, longitude: -82.42 },
  { latitude: 8.5, longitude: -82.42 },
];

test('siempre hay un bus esperando en la salida y todos van sobre el recorrido', () => {
  for (let now = 0; now < 4_000_000; now += 333_000) {
    const buses = busesOnPath(path, now);
    assert.ok(buses.length >= 2);
    assert.ok(buses.some((bus) => bus.latitude === 8.4));
    assert.ok(buses.every((bus) => bus.latitude >= 8.4 && bus.latitude <= 8.5));
  }
});

test('llegada sobre el recorrido, y aviso cuando el bus ya pasó', () => {
  const stop = { latitude: 8.45, longitude: -82.42 };
  const coming = estimateArrival(path[0], stop, path);
  assert.equal(coming.busPassed, false);
  assert.ok(Math.abs(coming.distanceMeters - pathLength(path) / 2) < 50);
  assert.equal(estimateArrival(path[1], stop, path).busPassed, true);
});
