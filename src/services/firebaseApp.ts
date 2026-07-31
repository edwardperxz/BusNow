import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { getFunctions, Functions } from 'firebase/functions';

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

const auth: Auth = shouldUseRealFirebase ? getAuth(app) : createNoopAuth();
const db: Firestore = shouldUseRealFirebase ? getFirestore(app) : createNoopFirestore();
const fn: Functions = shouldUseRealFirebase ? getFunctions(app, 'us-central1') : createNoopFunctions();

export { auth, db, fn };
export default app;
