import { Platform } from 'react-native';
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, initializeAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getFunctions, type Functions } from 'firebase/functions';
import AsyncStorage from '@react-native-async-storage/async-storage';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

function hasRequiredFirebaseConfig() {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.storageBucket &&
      firebaseConfig.messagingSenderId &&
      firebaseConfig.appId
  );
}

function createNoopAuth(): Auth {
  return {
    currentUser: null,
    getIdToken: async () => '',
  } as unknown as Auth;
}

function createNoopFirestore(): Firestore {
  return {} as Firestore;
}

function createNoopFunctions(): Functions {
  return {} as Functions;
}

const isTestRuntime = process.env.NODE_ENV === 'test' || Boolean(process.env.JEST_WORKER_ID);
const shouldUseRealFirebase = hasRequiredFirebaseConfig() && !isTestRuntime;

// Inicializar app solo si no existe
const app: FirebaseApp = getApps().length
  ? getApps()[0]
  : initializeApp(firebaseConfig);

/**
 * Resuelve `getReactNativePersistence` de forma robusta.
 *
 * Esta función solo existe en el build nativo de Firebase Auth. El mapa de `exports` del
 * paquete paraguas `firebase/auth` NO declara la condición `react-native`, así que según
 * cómo Metro resuelva las condiciones puede terminar cargando el build web (donde la
 * función es `undefined`). Por eso se intentan varias rutas antes de rendirse: primero el
 * paraguas y, si falla, el paquete interno `@firebase/auth` cuyo `exports` sí declara la
 * condición `react-native`.
 */
function resolveReactNativePersistence():
  | ((storage: unknown) => unknown)
  | null {
  // Metro construye el grafo de dependencias estáticamente: `require()` debe recibir un
  // literal, no una variable (require(moduleId) rompe el bundling). Por eso se intenta cada
  // candidato con un require estático en su propio try/catch. Primero el paraguas `firebase/auth`
  // y, si ahí no existe la función, el paquete interno `@firebase/auth` (cuyo `exports` sí
  // declara la condición `react-native`).
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const factory = require('firebase/auth')?.getReactNativePersistence;
    if (typeof factory === 'function') {
      return factory;
    }
  } catch {
    // Probar el siguiente candidato.
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const factory = require('@firebase/auth')?.getReactNativePersistence;
    if (typeof factory === 'function') {
      return factory;
    }
  } catch {
    // Sin candidatos válidos: se devuelve null y createAuth avisa/degrada.
  }

  return null;
}

/**
 * Crea la instancia de Auth con la persistencia correcta según la plataforma.
 *
 * En React Native, `getAuth()` usa persistencia SOLO en memoria: la sesión no sobrevive
 * a reinicios y `auth.currentUser` se vuelve `null` de forma transitoria, lo que provoca
 * que el conductor pierda la sesión y el servicio se apague solo (envíos "unauthenticated").
 * `initializeAuth` con AsyncStorage persiste la sesión en el dispositivo y mantiene
 * `auth.currentUser` estable. En web, la persistencia por defecto (IndexedDB/localStorage)
 * de `getAuth()` ya es correcta.
 */
function createAuth(firebaseApp: FirebaseApp): Auth {
  if (Platform.OS === 'web') {
    return getAuth(firebaseApp);
  }

  const getReactNativePersistence = resolveReactNativePersistence();

  // Sin `getReactNativePersistence` la sesión quedaría solo en memoria: es exactamente la
  // causa del auto-apagado del servicio del conductor. Se avisa de forma ruidosa en lugar
  // de degradar en silencio, para que el problema sea diagnosticable.
  if (!getReactNativePersistence) {
    console.error(
      '[firebaseApp] getReactNativePersistence no disponible: la sesión será SOLO en memoria ' +
        'y el conductor puede perder la sesión (servicio se apaga solo). Revisa la versión de ' +
        'firebase y la resolución de Metro.'
    );
    return getAuth(firebaseApp);
  }

  try {
    return initializeAuth(firebaseApp, {
      persistence: getReactNativePersistence(AsyncStorage) as never,
    });
  } catch {
    // `initializeAuth` lanza si Auth ya fue inicializado (p. ej. Fast Refresh);
    // en ese caso se reutiliza la instancia existente (que ya tiene la persistencia).
    return getAuth(firebaseApp);
  }
}

const auth: Auth = shouldUseRealFirebase ? createAuth(app) : createNoopAuth();
const db: Firestore = shouldUseRealFirebase ? getFirestore(app) : createNoopFirestore();
const fn: Functions = shouldUseRealFirebase ? getFunctions(app, 'us-central1') : createNoopFunctions();

/**
 * App Check: defensa contra clientes no oficiales que abusan de los callables públicos
 * (ETA, direcciones, places). Solo se inicializa en web con una clave reCAPTCHA v3; en nativo
 * requeriría un proveedor propio (pendiente). Es best-effort: si no hay clave o falla, la app
 * sigue funcionando y el enforcement del backend permanece apagado (gated por ENFORCE_APP_CHECK).
 */
function setupAppCheck(firebaseApp: FirebaseApp) {
  const siteKey = process.env.EXPO_PUBLIC_FIREBASE_APPCHECK_RECAPTCHA_KEY;
  if (!shouldUseRealFirebase || Platform.OS !== 'web' || !siteKey) {
    return;
  }

  try {
    // Import diferido: el módulo de App Check depende de globals del navegador; no debe
    // ejecutarse en nativo.
    const { initializeAppCheck, ReCaptchaV3Provider } = require('firebase/app-check');
    const debugToken = process.env.EXPO_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN;
    if (debugToken) {
      (globalThis as any).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
    }
    initializeAppCheck(firebaseApp, {
      provider: new ReCaptchaV3Provider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (error) {
    console.warn('[firebaseApp] No se pudo inicializar App Check:', error);
  }
}

setupAppCheck(app);

export { auth, db, fn };
export default app;
