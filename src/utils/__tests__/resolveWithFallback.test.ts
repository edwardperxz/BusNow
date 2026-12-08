import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveWithFallback } from '../resolveWithFallback';

const isEmpty = (value: number[]) => value.length === 0;
const ok = (value: number[]) => async () => value;
const fail = (message: string) => async (): Promise<number[]> => {
  throw new Error(message);
};

test('usa la fuente principal cuando trae datos', async () => {
  assert.deepEqual(await resolveWithFallback(ok([1]), fail('b'), isEmpty), [1]);
});

test('un fallo principal sin datos de respaldo es un error, no una lista vacía', async () => {
  await assert.rejects(resolveWithFallback(fail('principal'), ok([]), isEmpty), /principal/);
  await assert.rejects(resolveWithFallback(fail('principal'), fail('respaldo'), isEmpty), /principal/);
});

test('el respaldo cubre el fallo cuando tiene datos', async () => {
  assert.deepEqual(await resolveWithFallback(fail('a'), ok([2]), isEmpty), [2]);
});

test('vacío legítimo sigue siendo vacío aunque el respaldo falle', async () => {
  assert.deepEqual(await resolveWithFallback(ok([]), fail('b'), isEmpty), []);
});
