import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addSearchHistoryEntry,
  clearLocalSearchHistory,
  getSearchHistory,
  removeSearchHistoryEntry,
} from '../searchHistoryStore';

const entry = {
  mode: 'destination_mode' as const,
  originLat: null,
  originLng: null,
  destinationLat: 8.4,
  destinationLng: -82.4,
  destinationLabel: 'Boquete',
  selectedRouteId: null,
  routeName: null,
  routeOrigin: null,
  routeDestination: null,
};

test('el historial se separa por usuario y se puede borrar', async () => {
  await Promise.all([
    addSearchHistoryEntry('u1', entry),
    addSearchHistoryEntry('u1', entry),
    addSearchHistoryEntry(null, entry),
  ]);
  const mine = await getSearchHistory('u1');
  assert.equal(mine.length, 2);

  await removeSearchHistoryEntry('u1', mine[0].id);
  assert.equal((await getSearchHistory('u1')).length, 1);

  await clearLocalSearchHistory('u1');
  assert.deepEqual(await getSearchHistory('u1'), []);
  assert.equal((await getSearchHistory(null)).length, 1);
});
