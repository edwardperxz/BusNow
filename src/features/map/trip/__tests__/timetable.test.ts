import test from 'node:test';
import assert from 'node:assert/strict';

import { nextDeparture, pickFare, pickSchedule } from '../timetable';

const schedules = [
  { id: 'a', direction: 'Boquete to David', departureTimes: ['04:00', '16:10'] },
  { id: 'b', direction: 'David to Boquete', departureTimes: ['05:00', '17:00'] },
];

const fares = [
  { fromSeq: 1, toSeq: 11, general: 1.75 },
  { fromSeq: 11, toSeq: 18, general: 1 },
  { fromSeq: 1, toSeq: 18, general: 2.5 },
];

test('elige el horario del sentido de la ruta', () => {
  assert.equal(pickSchedule(schedules, 'David - Boquete')?.id, 'b');
  assert.equal(pickSchedule(schedules, 'Boquete - David')?.id, 'a');
  assert.equal(pickSchedule(schedules, 'David - San Carlitos'), null);
});

test('próxima salida en hora de Panamá, y la primera de mañana si ya no quedan', () => {
  // 20:00 UTC = 3:00 p.m. en Panamá.
  assert.deepEqual(nextDeparture(schedules[1], new Date('2026-12-08T20:00:00Z')), {
    from: 'David',
    time: '17:00',
    today: true,
  });
  assert.deepEqual(nextDeparture(schedules[1], new Date('2026-12-09T03:00:00Z')), {
    from: 'David',
    time: '05:00',
    today: false,
  });
});

test('pasaje según el tramo', () => {
  assert.deepEqual(pickFare(fares, 1, 18), { price: 2.5, upTo: false });
  assert.deepEqual(pickFare(fares, 12, 18), { price: 1, upTo: false });
  assert.deepEqual(pickFare(fares, 5, 15), { price: 2.5, upTo: true });
  assert.deepEqual(pickFare(fares), { price: 2.5, upTo: false });
  assert.equal(pickFare([], 1, 5), null);
});
