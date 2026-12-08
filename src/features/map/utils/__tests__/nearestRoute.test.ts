import test from 'node:test';
import assert from 'node:assert/strict';

import { nearestRouteByShape } from '../nearestRoute';

// Polylines codificadas: una en David (8.43, -82.43 → 8.44, -82.43) y otra en Boquete (8.78 → 8.79).
const DAVID = "onmr@nrbvNo}@?";
const BOQUETE = "_zqt@nrbvNo}@?";
const routes = [
  { id: 'boquete', geometryPolyline: BOQUETE },
  { id: 'david', geometryPolyline: DAVID },
  { id: 'sin-trazado', geometryPolyline: '' },
];

test('elige la ruta cuyo trazado pasa más cerca', () => {
  assert.equal(nearestRouteByShape({ latitude: 8.431, longitude: -82.431 }, routes), 'david');
  assert.equal(nearestRouteByShape({ latitude: 8.78, longitude: -82.43 }, routes), 'boquete');
});

test('sin trazados no elige ninguna', () => {
  assert.equal(nearestRouteByShape({ latitude: 8.43, longitude: -82.43 }, [{ id: 'a' }]), null);
});
