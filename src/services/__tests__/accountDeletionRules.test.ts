import test from 'node:test';
import assert from 'node:assert/strict';

import { getDeletionErrorKey, pickUserStorageKeys } from '../accountDeletionRules';

test('traduce los fallos de eliminación de cuenta a su mensaje', () => {
  assert.equal(getDeletionErrorKey({ code: 'auth/invalid-credential' }), 'deleteAccountWrongPassword');
  assert.equal(
    getDeletionErrorKey({ code: 'functions/failed-precondition', details: { reason: 'last-admin' } }),
    'deleteAccountLastAdmin'
  );
  assert.equal(getDeletionErrorKey({ code: 'client/timeout' }), 'deleteAccountUnconfirmed');
  assert.equal(getDeletionErrorKey(undefined), 'deleteAccountError');
});

test('borra solo las claves locales ligadas a la persona', () => {
  const keys = [
    '@auth_lastProfileUpdate',
    'driver.tracking.busId',
    '@busnow:map-usage:me:eta',
    '@busnow:map-usage:other:eta',
    '@busnow:device_id',
    'app_language',
  ];

  assert.deepEqual(pickUserStorageKeys(keys, 'me'), keys.slice(0, 3));
});
