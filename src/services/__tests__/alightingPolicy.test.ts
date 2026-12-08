import test from 'node:test';
import assert from 'node:assert/strict';

import { shouldAlightAtNearestStop, shouldAlightOnRoad, MAX_ALIGHT_WALK_METERS } from '../supabaseTransport';

// Política de bajada: cuándo bajarse en la parada más cercana al destino vs. seguir hasta el final
// del recorrido cuando el destino se desvía mucho de la ruta.

test('destino sobre la ruta: la parada más cercana está a una caminata razonable → bajarse ahí', () => {
  // Parada más cercana a 120 m (< radio) y final a 3 km: bajarse en la cercana aunque sea intermedia.
  assert.equal(shouldAlightAtNearestStop(120, 3000), true);
});

test('borde del radio: exactamente en el radio de caminata → bajarse en la cercana', () => {
  assert.equal(shouldAlightAtNearestStop(MAX_ALIGHT_WALK_METERS, 5000), true);
});

test('destino desviado pero bajarse ahorra una caminata grande → bajarse en la cercana', () => {
  // Cercana a 600 m (> radio) y final a 2 km: seguir hasta el final dejaría al pasajero mucho más
  // lejos, así que conviene bajarse antes ("si está muy lejos, sí debe bajarse").
  assert.equal(shouldAlightAtNearestStop(600, 2000), true);
});

test('destino desviado y el final queda casi igual de cerca → seguir hasta el final', () => {
  // Cercana a 600 m y final a 700 m: bajarse en medio solo ahorra 100 m; mejor no dejar al pasajero
  // en medio de la ruta y llevarlo hasta la última parada del trayecto.
  assert.equal(shouldAlightAtNearestStop(600, 700), false);
});

test('destino muy desviado, ruta paralela (todas las paradas igual de lejos) → seguir hasta el final', () => {
  // Cercana a 900 m y final a 950 m: la ruta corre en paralelo al destino; no hay una bajada
  // claramente mejor a mitad de ruta → seguir hasta el final.
  assert.equal(shouldAlightAtNearestStop(900, 950), false);
});

test('la parada más cercana ES la última del trayecto → seguir/bajarse dan la misma parada', () => {
  // Misma distancia (el destino está más allá del final del recorrido): la política devuelve false
  // ("seguir hasta el final"), pero como la parada más cercana ya ES la última, se baja en la misma.
  assert.equal(shouldAlightAtNearestStop(1500, 1500), false);
});

test('bajada en la calle: solo si la ruta pasa cerca y ahorra caminata de verdad', () => {
  // Mezcla Gourmet: la calle a 20 m y la parada a 280 m.
  assert.equal(shouldAlightOnRoad(280, 20), true);
  // Parada a 100 m o menos: se usa la parada; a partir de ahí, la calle.
  assert.equal(shouldAlightOnRoad(100, 20), false);
  assert.equal(shouldAlightOnRoad(101, 20), true);
  // La calle no acerca más que la parada.
  assert.equal(shouldAlightOnRoad(150, 160), false);
  // Parada lejana y la ruta pasa cerca.
  assert.equal(shouldAlightOnRoad(900, 300), true);
  // La ruta tampoco pasa cerca.
  assert.equal(shouldAlightOnRoad(900, MAX_ALIGHT_WALK_METERS + 1), false);
});
