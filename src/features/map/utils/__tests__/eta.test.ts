import test from 'node:test';
import assert from 'node:assert/strict';

import { formatArrivalTime, formatEtaMinutes, remainingSeconds } from '../eta';

test('remainingSeconds descuenta lo transcurrido desde el instante del cálculo', () => {
  const anchor = new Date(2024, 0, 1, 10, 0, 0).getTime();
  // Justo al medirlo: falta todo.
  assert.equal(remainingSeconds(600, anchor, anchor), 600);
  // Un minuto después: falta un minuto menos.
  assert.equal(remainingSeconds(600, anchor, anchor + 60_000), 540);
  // Pasado el tiempo estimado no se devuelven negativos.
  assert.equal(remainingSeconds(600, anchor, anchor + 900_000), 0);
});

test('remainingSeconds ignora anclas en el futuro (reloj desfasado)', () => {
  const anchor = new Date(2024, 0, 1, 10, 0, 0).getTime();
  assert.equal(remainingSeconds(300, anchor, anchor - 60_000), 300);
});

test('formatEtaMinutes no dice "0 min": por debajo del minuto el bus está llegando', () => {
  assert.equal(formatEtaMinutes(0), null);
  assert.equal(formatEtaMinutes(45), null);
  assert.equal(formatEtaMinutes(46), 1);
  assert.equal(formatEtaMinutes(90), 2);
  assert.equal(formatEtaMinutes(600), 10);
});

test('formatArrivalTime se ancla en el instante del cálculo y no se desplaza sola', () => {
  const anchor = new Date(2024, 0, 1, 10, 0, 0).getTime();
  // Este era el fallo real: al pasar el tiempo sin recalcular, la hora mostrada huía hacia el
  // futuro. Anclada al cálculo, la llegada es siempre el mismo punto del reloj.
  assert.equal(formatArrivalTime(23 * 60, anchor), '10:23 a.m.');
  assert.equal(formatArrivalTime(23 * 60, anchor), formatArrivalTime(23 * 60, anchor));
  // + 90 min cruza la hora.
  assert.equal(formatArrivalTime(90 * 60, anchor), '11:30 a.m.');
  // Padding de minutos.
  assert.equal(formatArrivalTime(5 * 60, anchor), '10:05 a.m.');
});

test('formatArrivalTime usa reloj de 12 h localizado', () => {
  const afternoon = new Date(2024, 0, 1, 15, 40, 0).getTime();
  assert.equal(formatArrivalTime(5 * 60, afternoon), '3:45 p.m.');
  assert.equal(formatArrivalTime(5 * 60, afternoon, 'en'), '3:45 PM');

  // Medianoche y mediodía son los casos que rompen un `% 12` ingenuo.
  const midnight = new Date(2024, 0, 1, 0, 10, 0).getTime();
  assert.equal(formatArrivalTime(0, midnight), '12:10 a.m.');
  const noon = new Date(2024, 0, 1, 12, 10, 0).getTime();
  assert.equal(formatArrivalTime(0, noon), '12:10 p.m.');
});
