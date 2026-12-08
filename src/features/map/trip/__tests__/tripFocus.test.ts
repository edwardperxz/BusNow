import test from 'node:test';
import assert from 'node:assert/strict';

import { alightFocus, boardingFocus } from '../tripFocus';
import type { TripPlan } from '../types';

const at = (n: number) => ({ latitude: n, longitude: -n });
const leg = (id: string, kind: 'walk' | 'bus', from: number, to: number) => ({
  id,
  kind,
  from: { coordinate: at(from) },
  to: { coordinate: at(to) },
});
const plan = {
  legs: [leg('a', 'walk', 1, 2), leg('b', 'bus', 2, 8), leg('c', 'walk', 8, 9)],
} as unknown as TripPlan;
const paths: Record<string, Array<ReturnType<typeof at>>> = { a: [at(1), at(2)], b: [at(2), at(8)], c: [at(8), at(9)] };
const coordinatesOf = (id: string) => paths[id] ?? [];

test('el abordaje encuadra la caminata, la parada y al pasajero, sin el recorrido del bus', () => {
  assert.deepEqual(boardingFocus(plan, coordinatesOf, at(0)), [at(1), at(2), at(2), at(0)]);
  assert.deepEqual(boardingFocus(plan, () => [], null), [at(2)]);
});

test('la bajada encuadra el punto de bajada y la caminata final', () => {
  assert.deepEqual(alightFocus(plan, coordinatesOf), [at(8), at(8), at(9), at(9)]);
});
