import test from 'node:test';
import assert from 'node:assert/strict';

import { buildMapUsageStatus, mergeUsageState } from '../mapUsageService';

test('mergeUsageState prefers the latest remote usage state', () => {
  const merged = mergeUsageState(
    { usageCount: 2, updatedAt: 100 },
    { usageCount: 5, updatedAt: 200 }
  );

  assert.deepEqual(merged, { usageCount: 5, updatedAt: 200 });
});

test('buildMapUsageStatus blocks access once the limit is reached', () => {
  const status = buildMapUsageStatus(5, 5, false);

  assert.equal(status.allowed, false);
  assert.equal(status.remaining, 0);
  assert.equal(status.usageCount, 5);
});
