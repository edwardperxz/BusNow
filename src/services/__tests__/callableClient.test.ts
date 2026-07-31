import test from 'node:test';
import assert from 'node:assert/strict';

process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'AIzaTest1234567890';
process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN = 'busnow-test.firebaseapp.com';
process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID = 'busnow-test';
process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET = 'busnow-test.firebasestorage.app';
process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID = '1234567890';
process.env.EXPO_PUBLIC_FIREBASE_APP_ID = '1:1234567890:web:abcdef';
process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID = 'G-1234567890';

import { CallableClientError, callCallableWithPolicy } from '../callableClient';

test('preserves string transport errors as the thrown message', async () => {
  const callable = async () => {
    throw 'Transport request failed';
  };

  await assert.rejects(
    () => callCallableWithPolicy(callable, { foo: 'bar' }, 'fallback message'),
    (error: unknown) => {
      assert.ok(error instanceof CallableClientError);
      assert.equal(error.message, 'Transport request failed');
      return true;
    }
  );
});
