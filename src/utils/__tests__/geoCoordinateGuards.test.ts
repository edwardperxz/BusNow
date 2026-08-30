/**
 * Regresión del cierre de la app al poner un destino.
 *
 * Tres paradas del dataset («Escuela de Caimito», «Dolega - Terpel», «MINSA CAPSI») están guardadas
 * con la longitud sin punto decimal: `-8242429299521820` en lugar de `-82.42429299521820`. Como es
 * un número finito, pasaba todos los filtros `Number.isFinite` del código y llegaba intacto a
 * `react-native-maps`. En iOS eso no produce un error de JavaScript: revienta el mapa nativo y la
 * app se cierra sin dejar nada en el log. Estos tests fijan el criterio correcto —una coordenada
 * pintable está DENTRO del planeta— y comprueban que esas paradas no entran al grafo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { isRenderableCoordinate, sanitizeCoordinates } from '../geo';
import { keepRenderableStops } from '../../services/supabaseTransport';

/** Valores exactos leídos de Supabase el día en que se reprodujo el fallo. */
const CORRUPTED_STOPS = [
  { id: '43898446', name: 'Escuela de Caimito', lat: 8.54603963100825, lng: -8242225615980980 },
  { id: '9f5afbef', name: 'Dolega - Terpel', lat: 8.57769609897819, lng: -8242308662030290 },
  { id: '0ad09d17', name: 'MINSA CAPSI', lat: 8.54290828251526, lng: -8242429299521820 },
];

const GOOD_STOPS = [
  { id: 'terminal', name: 'Terminal de David', lat: 8.43474225163043, lng: -82.4218306435899 },
  { id: 'boquete', name: 'Boquete', lat: 8.7803, lng: -82.4408 },
];

test('una longitud sin punto decimal es finita pero NO es pintable', () => {
  const corrupted = { latitude: 8.5429, longitude: -8242429299521820 };
  assert.equal(Number.isFinite(corrupted.longitude), true, 'el filtro antiguo la daba por buena');
  assert.equal(isRenderableCoordinate(corrupted), false);
});

test('isRenderableCoordinate acepta el rango real y rechaza todo lo demás', () => {
  assert.equal(isRenderableCoordinate({ latitude: 8.43, longitude: -82.42 }), true);
  assert.equal(isRenderableCoordinate({ latitude: 90, longitude: 180 }), true);
  assert.equal(isRenderableCoordinate({ latitude: -90, longitude: -180 }), true);
  assert.equal(isRenderableCoordinate({ latitude: 90.1, longitude: 0 }), false);
  assert.equal(isRenderableCoordinate({ latitude: 0, longitude: 180.1 }), false);
  assert.equal(isRenderableCoordinate({ latitude: Number.NaN, longitude: 0 }), false);
  assert.equal(isRenderableCoordinate({ latitude: 0, longitude: Number.POSITIVE_INFINITY }), false);
  assert.equal(isRenderableCoordinate(null), false);
  assert.equal(isRenderableCoordinate(undefined), false);
});

test('sanitizeCoordinates quita los puntos imposibles y conserva el orden', () => {
  const points = [
    { latitude: 8.43, longitude: -82.42 },
    { latitude: 8.54, longitude: -8242429299521820 },
    { latitude: 8.78, longitude: -82.44 },
  ];
  const clean = sanitizeCoordinates(points);
  assert.deepEqual(clean, [points[0], points[2]]);
});

test('sanitizeCoordinates devuelve el MISMO array cuando no hay nada que quitar', () => {
  // El mapa compara sus props por identidad: una copia nueva en cada render le haría reprocesar el
  // trazado entero decenas de veces por segundo mientras se dibuja el viaje.
  const points = [
    { latitude: 8.43, longitude: -82.42 },
    { latitude: 8.78, longitude: -82.44 },
  ];
  assert.equal(sanitizeCoordinates(points), points);
});

test('las paradas corruptas del dataset no entran al grafo de transporte', () => {
  const kept = keepRenderableStops([...GOOD_STOPS, ...CORRUPTED_STOPS]);
  assert.deepEqual(
    kept.map((stop) => stop.id),
    GOOD_STOPS.map((stop) => stop.id)
  );
});

test('keepRenderableStops también descarta lat/lng nulos', () => {
  const kept = keepRenderableStops([
    ...GOOD_STOPS,
    { id: 'sin-coords', name: 'Parada sin coordenadas', lat: null, lng: null },
  ]);
  assert.equal(kept.length, GOOD_STOPS.length);
});
