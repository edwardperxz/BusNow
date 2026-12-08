import test from 'node:test';
import assert from 'node:assert/strict';
import { matchStops } from '../stopSearch';

const stops = [
  { name: 'Escuela Alto Boquete', lat: 8.73, lng: -82.43 },
  { name: 'Terminal de Boquete', lat: 8.776, lng: -82.432 },
  { name: 'Estación de Buses San Carlitos', lat: 8.467, lng: -82.446 },
  { name: 'Parada sin coordenadas Boquete', lat: null, lng: null },
];

test('la terminal va primero y se ignoran paradas sin coordenadas', () => {
  const result = matchStops('boquete', stops, 'Parada de bus');
  assert.deepEqual(
    result.map((item) => item.structured_formatting.main_text),
    ['Terminal de Boquete', 'Escuela Alto Boquete']
  );
  assert.equal(result[0].place_id, 'coord:8.776,-82.432');
});

test('ignora tildes y mayúsculas', () => {
  assert.equal(matchStops('ESTACION', stops, 'Parada de bus').length, 1);
});

test('no sugiere nada con menos de tres letras', () => {
  assert.deepEqual(matchStops('bo', stops, 'Parada de bus'), []);
});
