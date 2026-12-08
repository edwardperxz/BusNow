import test from 'node:test';
import assert from 'node:assert/strict';

import { arrivalAlertKey, decideArrivalAlert } from '../arrivalAlert';

const now = 1_000_000_000;

test('espera hasta que falten 3 minutos', () => {
  assert.deepEqual(decideArrivalAlert({ durationSeconds: 600, anchorMs: now }, now), {
    action: 'wait',
    delayMs: 420_000,
  });
});

test('descuenta el tiempo transcurrido desde la medición', () => {
  assert.deepEqual(decideArrivalAlert({ durationSeconds: 600, anchorMs: now - 420_000 }, now), {
    action: 'fire',
  });
});

test('no avisa si la llegada prevista quedó atrás', () => {
  assert.equal(decideArrivalAlert({ durationSeconds: 60, anchorMs: now - 600_000 }, now).action, 'skip');
});

test('la clave depende de ruta y parada, no del vehículo', () => {
  const stop = { latitude: 8.4295, longitude: -82.436 };
  assert.equal(arrivalAlertKey('r1', stop), arrivalAlertKey('r1', { ...stop }));
  assert.notEqual(arrivalAlertKey('r1', stop), arrivalAlertKey('r2', stop));
  assert.equal(arrivalAlertKey(null, stop), null);
});
