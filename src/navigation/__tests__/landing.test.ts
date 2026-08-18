import test from 'node:test';
import assert from 'node:assert/strict';

import { getLandingScreenForRole } from '../landing';

// Regla del objetivo: un driver SIEMPRE entra fuera del modo conductor.
test('driver entra fuera del modo conductor: mapa + modo pasajero', () => {
  assert.deepEqual(getLandingScreenForRole('driver'), { screen: 'map', mode: 'passenger' });
});

test('passenger aterriza en el mapa en modo pasajero', () => {
  assert.deepEqual(getLandingScreenForRole('passenger'), { screen: 'map', mode: 'passenger' });
});

test('admin aterriza en el mapa como pasajero (CRM solo en web)', () => {
  assert.deepEqual(getLandingScreenForRole('admin'), { screen: 'map', mode: 'passenger' });
});
