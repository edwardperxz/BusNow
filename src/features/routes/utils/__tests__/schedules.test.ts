import test from 'node:test';
import assert from 'node:assert/strict';

import { formatDepartureTime, getNextDepartureIndex, normalizeDepartureTimes, parseDirection } from '../schedules';

test('normaliza, ordena y descarta horas inválidas', () => {
  assert.deepEqual(normalizeDepartureTimes(['14:30', '5:00', 'x', '25:00', '14:30']), ['05:00', '14:30']);
  assert.deepEqual(normalizeDepartureTimes('["06:00"]'), ['06:00']);
  assert.deepEqual(normalizeDepartureTimes(null), []);
});

test('la próxima salida se calcula en hora de Panamá', () => {
  const times = ['05:00', '12:00', '18:00'];
  // 16:30 UTC = 11:30 en Panamá.
  assert.equal(getNextDepartureIndex(times, new Date('2026-01-01T16:30:00Z')), 1);
  assert.equal(getNextDepartureIndex(times, new Date('2026-01-01T17:00:00Z')), 1);
  // 02:00 UTC = 21:00 del día anterior: ya no quedan.
  assert.equal(getNextDepartureIndex(times, new Date('2026-01-02T02:00:00Z')), -1);
});

test('separa el sentido y formatea la hora', () => {
  assert.deepEqual(parseDirection('David to Boquete'), { from: 'David', to: 'Boquete' });
  assert.equal(parseDirection('Circular'), null);
  assert.equal(formatDepartureTime('14:05', 'es'), '2:05 p.m.');
  assert.equal(formatDepartureTime('00:00', 'en'), '12:00 AM');
});
