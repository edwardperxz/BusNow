import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ensureDriverAuthReady,
  isUnauthenticatedError,
  DRIVER_UNAUTHENTICATED_CODE,
  type DriverAuthLike,
} from '../driverAuthReady';

function makeUser(onGetIdToken?: () => void) {
  return {
    getIdToken: async () => {
      onGetIdToken?.();
      return 'fake-token';
    },
  };
}

test('lanza unauthenticated cuando no hay sesión y no se puede restaurar', async () => {
  const authLike: DriverAuthLike = { currentUser: null };
  await assert.rejects(
    () => ensureDriverAuthReady(authLike),
    (error: unknown) => {
      assert.ok(isUnauthenticatedError(error));
      assert.equal((error as { code?: string }).code, DRIVER_UNAUTHENTICATED_CODE);
      return true;
    }
  );
});

test('espera authStateReady y NO se apaga si la sesión se restaura (parpadeo transitorio)', async () => {
  let restored = false;
  const user = makeUser();
  const authLike: DriverAuthLike = {
    get currentUser() {
      return restored ? user : null;
    },
    authStateReady: async () => {
      // Simula la restauración asíncrona de la persistencia RN.
      restored = true;
    },
  };

  // No debe lanzar: la sesión aparece tras authStateReady().
  await ensureDriverAuthReady(authLike);
});

test('pre-calienta el token de ID antes de continuar', async () => {
  let tokenRequested = false;
  const authLike: DriverAuthLike = {
    currentUser: makeUser(() => {
      tokenRequested = true;
    }),
  };

  await ensureDriverAuthReady(authLike);
  assert.equal(tokenRequested, true);
});

test('un fallo de getIdToken no rompe el envío (lo maneja la política de reintentos)', async () => {
  const authLike: DriverAuthLike = {
    currentUser: {
      getIdToken: async () => {
        throw new Error('network');
      },
    },
  };

  // No debe lanzar: el fallo de token se tolera aquí.
  await ensureDriverAuthReady(authLike);
});
