import test from 'node:test';
import assert from 'node:assert/strict';

import { createSingleFlight, firstMatch, makeSessionCache } from '../sessionCache';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('makeSessionCache devuelve el valor cacheado antes de expirar', () => {
  const cache = makeSessionCache<number>();
  cache.set('a', 42, 10_000);
  assert.equal(cache.get('a'), 42);
});

test('makeSessionCache respeta un TTL corto (caché negativa)', async () => {
  const cache = makeSessionCache<string[]>();
  // TTL negativo corto: los resultados vacíos no deben quedar cacheados indefinidamente.
  cache.set('sin-resultados', [], 20);
  assert.deepEqual(cache.get('sin-resultados'), []);
  await delay(40);
  assert.equal(cache.get('sin-resultados'), undefined, 'la entrada debe expirar y purgarse');
});

test('createSingleFlight deduplica peticiones concurrentes con la misma clave', async () => {
  const run = createSingleFlight();
  let calls = 0;
  const factory = async () => {
    calls += 1;
    await delay(20);
    return 'ok';
  };

  const [a, b, c] = await Promise.all([
    run('q', factory),
    run('q', factory),
    run('q', factory),
  ]);

  assert.equal(calls, 1, 'una sola petición real para 3 llamadas concurrentes idénticas');
  assert.deepEqual([a, b, c], ['ok', 'ok', 'ok']);
});

test('createSingleFlight libera la clave tras resolver (permite refrescar luego)', async () => {
  const run = createSingleFlight();
  let calls = 0;
  const factory = async () => {
    calls += 1;
    return calls;
  };

  await run('q', factory);
  await run('q', factory);

  assert.equal(calls, 2, 'peticiones secuenciales no comparten promesa una vez resuelta');
});

test('createSingleFlight no cachea fallos: la clave se libera al rechazar', async () => {
  const run = createSingleFlight();
  let calls = 0;
  const failing = async () => {
    calls += 1;
    throw new Error('boom');
  };

  await assert.rejects(() => run('q', failing));
  await assert.rejects(() => run('q', failing));
  assert.equal(calls, 2, 'un fallo no debe quedar memorizado');
});

test('firstMatch devuelve el primer resultado no vacío aunque otro sea más lento', async () => {
  // Geoapify lento (con resultados) vs Nominatim rápido (con resultados): gana el rápido.
  const geoapifyLento = delay(60).then(() => ['geoapify']);
  const nominatimRapido = delay(10).then(() => ['nominatim']);

  const winner = await firstMatch(
    [geoapifyLento, nominatimRapido],
    (r) => r.length > 0,
    [] as string[]
  );

  assert.deepEqual(winner, ['nominatim'], 'gana el primero con resultados, no espera al lento');
});

test('firstMatch ignora resultados vacíos y espera a uno con contenido', async () => {
  // El proveedor rápido vuelve vacío; debe ganar el lento que sí trae resultados.
  const rapidoVacio = delay(10).then(() => [] as string[]);
  const lentoConDatos = delay(40).then(() => ['ok']);

  const winner = await firstMatch(
    [rapidoVacio, lentoConDatos],
    (r) => r.length > 0,
    [] as string[]
  );

  assert.deepEqual(winner, ['ok'], 'un vacío no gana la carrera');
});

test('firstMatch devuelve el fallback cuando todos resuelven sin match', async () => {
  const a = delay(10).then(() => [] as string[]);
  const b = delay(20).then(() => [] as string[]);

  const winner = await firstMatch([a, b], (r) => r.length > 0, ['fallback']);
  assert.deepEqual(winner, ['fallback'], 'si nadie cumple, se usa el fallback');
});

test('claves distintas no se deduplican entre sí', async () => {
  const run = createSingleFlight();
  let calls = 0;
  const factory = async () => {
    calls += 1;
    await delay(10);
    return calls;
  };

  await Promise.all([run('a', factory), run('b', factory)]);
  assert.equal(calls, 2, 'claves distintas ejecutan peticiones independientes');
});
