import AsyncStorage from '@react-native-async-storage/async-storage';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';

import { auth, fn } from './firebaseApp';
import { callCallableWithPolicy } from './callableClient';
import { stopBackgroundTracking } from './driverBackgroundLocation';
import { pickUserStorageKeys } from './accountDeletionRules';
import { clearLocalSearchHistory } from './searchHistoryStore';
import { translate } from './i18n';

/**
 * Elimina la cuenta de la sesión actual. Reautentica primero porque el backend exige un inicio de
 * sesión reciente. No cierra la sesión: eso lo hace quien llama, con `AuthContext`.
 */
export async function deleteCurrentAccount(password: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.email) {
    throw new Error(translate('system.noSession'));
  }

  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  // El token en caché conserva el `auth_time` antiguo hasta que se fuerza su renovación.
  await user.getIdToken(true);

  // Un conductor en servicio no debe seguir publicando su ubicación mientras se borra la cuenta.
  await stopBackgroundTracking().catch(() => undefined);

  // Sin reintentos: tras borrar la cuenta, un segundo intento fallaría como "no autenticado".
  await callCallableWithPolicy(
    httpsCallable(fn, 'deleteMyAccount'),
    {},
    translate('system.deleteAccountFailed'),
    { timeoutMs: 60_000, maxRetries: 0 }
  );
}

/** Borra del dispositivo los datos de la persona. Best-effort: la cuenta ya no existe. */
export async function clearLocalUserData(uid: string): Promise<void> {
  try {
    // Historial de búsquedas y lugares recientes.
    await clearLocalSearchHistory(uid);
    const keys = pickUserStorageKeys(await AsyncStorage.getAllKeys(), uid);
    await Promise.all(keys.map((key) => AsyncStorage.removeItem(key)));
  } catch (error) {
    console.warn('[accountDeletion] No se pudieron borrar los datos locales:', error);
  }
}
