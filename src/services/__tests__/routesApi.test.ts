import test from 'node:test';
import assert from 'node:assert/strict';

import { shouldUseFirestoreFallback } from '../routesApi';

test('uses Firestore fallback for callable transport and auth failures', () => {
  assert.equal(shouldUseFirestoreFallback({ code: 'functions/unauthenticated' }), true);
  assert.equal(shouldUseFirestoreFallback({ code: 'functions/permission-denied' }), true);
  assert.equal(shouldUseFirestoreFallback('Transport request failed'), true);
  assert.equal(shouldUseFirestoreFallback({ code: 'functions/ok' }), false);
});
