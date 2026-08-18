import test from 'node:test';
import assert from 'node:assert/strict';

import { buildBusTrace } from '../busTrace';

// Trazado horizontal oeste→este a lat 8.43 (recto), tramos de ~0.01° de longitud (~1.1 km c/u).
const ROUTE = [
  { latitude: 8.43, longitude: -82.44 }, // p0
  { latitude: 8.43, longitude: -82.43 }, // p1
  { latitude: 8.43, longitude: -82.42 }, // p2
  { latitude: 8.43, longitude: -82.41 }, // p3
];

const MAX_ALIGHT_WALK = 400;

test('el trazo se ENGANCHA hasta la parada de bajada, aunque quede PASADO el destino', () => {
  // Destino apenas al sur de la línea, proyecta cerca de lng -82.425 (segmento p1→p2).
  const destination = { latitude: 8.428, longitude: -82.425 };
  // Parada de bajada MÁS AL ESTE que el destino (lng -82.419): un poco más allá del destino.
  const alightStop = { lat: 8.4295, lng: -82.419 };

  const trace = buildBusTrace(ROUTE, destination, alightStop, MAX_ALIGHT_WALK);
  const end = trace[trace.length - 1];

  // El fin del trazo coincide con la proyección de la PARADA (~-82.419), no con la del destino.
  assert.ok(Math.abs(end.longitude - -82.419) < 0.0005, `fin en lng=${end.longitude}, se esperaba ~-82.419 (parada)`);
  // Y queda claramente al este de donde proyecta el destino (~-82.425): el trazo llegó a la parada.
  assert.ok(end.longitude > -82.425, 'el trazo debe extenderse PASADO la proyección del destino, hasta la parada');
});

test('el trazo llega a la parada aunque esté ANTES del destino (no lo sobrepasa)', () => {
  // Destino al este (proyecta ~-82.415); parada de bajada antes (lng -82.421).
  const destination = { latitude: 8.428, longitude: -82.415 };
  const alightStop = { lat: 8.4295, lng: -82.421 };

  const trace = buildBusTrace(ROUTE, destination, alightStop, MAX_ALIGHT_WALK);
  const end = trace[trace.length - 1];

  assert.ok(Math.abs(end.longitude - -82.421) < 0.0005, `fin en lng=${end.longitude}, se esperaba ~-82.421 (parada)`);
});

test('sin parada de bajada conocida: se recorta en la proyección del destino (caminata razonable)', () => {
  const destination = { latitude: 8.4297, longitude: -82.425 }; // ~35 m de la línea → ≤ 400 m
  const trace = buildBusTrace(ROUTE, destination, null, MAX_ALIGHT_WALK);
  const end = trace[trace.length - 1];

  assert.ok(Math.abs(end.longitude - -82.425) < 0.0005, `fin en lng=${end.longitude}, se esperaba ~-82.425 (destino)`);
});

test('parada con coordenadas inválidas: cae al recorte por destino (no rompe)', () => {
  const destination = { latitude: 8.4297, longitude: -82.425 };
  const trace = buildBusTrace(ROUTE, destination, { lat: null, lng: undefined }, MAX_ALIGHT_WALK);
  const end = trace[trace.length - 1];

  assert.ok(Math.abs(end.longitude - -82.425) < 0.0005, `fin en lng=${end.longitude}, se esperaba ~-82.425 (destino)`);
});

test('sin passengerPoint o trazado insuficiente: devuelve el trazado sin recortar', () => {
  assert.deepEqual(buildBusTrace(ROUTE, null, { lat: 8.43, lng: -82.42 }, MAX_ALIGHT_WALK), ROUTE);
  assert.deepEqual(
    buildBusTrace([{ latitude: 8.43, longitude: -82.44 }], { latitude: 8.428, longitude: -82.425 }, null, MAX_ALIGHT_WALK),
    [{ latitude: 8.43, longitude: -82.44 }]
  );
});
