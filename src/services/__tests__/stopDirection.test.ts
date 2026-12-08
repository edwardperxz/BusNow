import test from 'node:test';
import assert from 'node:assert/strict';
import { isStopInDirection } from '../routePlanning';

const dolega = { latitude: 8.5777, longitude: -82.42309 };
const boquete = { latitude: 8.77623, longitude: -82.43189 };

test('estando en la parada no se avisa de sentido contrario', () => {
  const unPasoAlSur = { latitude: dolega.latitude - 0.00002, longitude: dolega.longitude };
  assert.equal(isStopInDirection(dolega, boquete, unPasoAlSur), true);
});

test('una parada lejana en sentido opuesto sigue detectándose', () => {
  const kilometroAlSur = { latitude: dolega.latitude - 0.01, longitude: dolega.longitude };
  assert.equal(isStopInDirection(dolega, boquete, kilometroAlSur), false);
});
