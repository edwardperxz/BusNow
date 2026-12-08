import test from 'node:test';
import assert from 'node:assert/strict';

import { fetchAllRows } from '../fetchAllRows';

const table = Array.from({ length: 2500 }, (_, id) => ({ id }));
const page = async (from: number, to: number) => ({ data: table.slice(from, to + 1), error: null });

test('lee todas las páginas, no solo las primeras 1000 filas', async () => {
  const { data, error } = await fetchAllRows(page);
  assert.equal(error, null);
  assert.deepEqual(data, table);
});

test('un fallo a mitad no devuelve una lista incompleta', async () => {
  const { data, error } = await fetchAllRows(async (from: number, to: number) =>
    from === 0 ? page(from, to) : { data: null, error: { message: 'red' } },
  );
  assert.equal(data, null);
  assert.deepEqual(error, { message: 'red' });
});
