import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut as firebaseSignOut
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth, db } from '../services/firebaseApp';

export type AuthenticatedUserRole = 'passenger' | 'driver' | 'admin';
export type PublicUserRole = 'passenger' | 'driver';
export type UserRole = AuthenticatedUserRole | null;

export interface UserProfile {
  uid: string;
  email?: string;
  role: UserRole;
  name?: string;
  busNumber?: string; // Solo para conductores
  currentRouteId?: string;
  isAnonymous?: boolean; // Usuario sin registrar
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isAnonymous: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, role: PublicUserRole, name?: string, busNumber?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  continueAsGuest: () => void;
  updateProfile: (name: string) => Promise<void>;
  updateUserProfile: (updates: Partial<UserProfile>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Reenvía un error conservando el `code` de Firebase para poder traducirlo en la UI. */
function rethrowWithCode(error: any, fallbackMessage: string): never {
  const err = new Error(error?.message || fallbackMessage);
  if (error?.code) {
    (err as any).code = error.code;
  }
  throw err;
}

function normalizeUserRole(role: unknown): UserRole {
  if (role === 'user') {
    return 'passenger';
  }

  if (role === 'passenger' || role === 'driver' || role === 'admin') {
    return role;
  }

  return null;
}

/** Crea un perfil de invitado en memoria (sin persistir). */
function createGuestProfile(): UserProfile {
  return {
    uid: `guest_${Date.now()}`,
    role: null,
    isAnonymous: true,
  };
}

/** Máximo de veces que un usuario puede editar su perfil (1 cada 14 días). */
const PROFILE_UPDATE_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;
const LAST_PROFILE_UPDATE_KEY = '@auth_lastProfileUpdate';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAnonymous, setIsAnonymous] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);

      if (firebaseUser) {
        try {
          await AsyncStorage.removeItem('@anonymous_user');
          setIsAnonymous(false);

          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            const data = userDoc.data() as Partial<UserProfile>;
            setProfile({
              uid: firebaseUser.uid,
              email: firebaseUser.email ?? data.email,
              name: data.name,
              busNumber: data.busNumber,
              currentRouteId: data.currentRouteId,
              isAnonymous: false,
              role: normalizeUserRole(data.role),
            });
          } else {
            setProfile(null);
          }
        } catch (error) {
          console.error('Error cargando perfil:', error);
          setProfile(null);
        }

        setLoading(false);
        return;
      }

      // Sin sesión Firebase: restaurar el invitado guardado o crear uno nuevo.
      // Así, al terminar la carga, SIEMPRE hay un perfil coherente (registrado o
      // invitado) y nunca un estado intermedio "sin usuario" que otra capa tenga
      // que corregir de forma asíncrona (fuente de parpadeos en el arranque).
      try {
        const anonymousData = await AsyncStorage.getItem('@anonymous_user');
        if (anonymousData) {
          const anonProfile = JSON.parse(anonymousData) as UserProfile;
          setProfile(anonProfile);
          setIsAnonymous(true);
        } else {
          const guestProfile = createGuestProfile();
          await AsyncStorage.setItem('@anonymous_user', JSON.stringify(guestProfile));
          setProfile(guestProfile);
          setIsAnonymous(true);
        }
      } catch (error) {
        console.error('Error inicializando usuario invitado:', error);
        // Último recurso: invitado solo en memoria, para no dejar la app sin usuario.
        setProfile(createGuestProfile());
        setIsAnonymous(true);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const signIn = async (email: string, password: string) => {
    try {
      await AsyncStorage.removeItem('@anonymous_user');
      setIsAnonymous(false);
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const userDoc = await getDoc(doc(db, 'users', userCredential.user.uid));

      if (!userDoc.exists()) {
        await firebaseSignOut(auth);
        throw new Error('Tu cuenta no tiene un perfil configurado');
      }

      const role = normalizeUserRole(userDoc.data()?.role);
      if (!role) {
        await firebaseSignOut(auth);
        throw new Error('Tu cuenta no tiene un rol válido configurado');
      }
    } catch (error: any) {
      rethrowWithCode(error, 'Error al iniciar sesión');
    }
  };

  const signUp = async (
    email: string,
    password: string,
    role: PublicUserRole,
    name?: string,
    busNumber?: string
  ) => {
    try {
      await AsyncStorage.removeItem('@anonymous_user');
      setIsAnonymous(false);
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const uid = userCredential.user.uid;

      // Crear perfil en Firestore
      const userProfile: UserProfile = {
        uid,
        email,
        role,
        name,
        ...(role === 'driver' && busNumber ? { busNumber } : {})
      };

      await setDoc(doc(db, 'users', uid), userProfile);
    } catch (error: any) {
      rethrowWithCode(error, 'Error al registrarse');
    }
  };

  const resetPassword = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (error: any) {
      rethrowWithCode(error, 'No se pudo enviar el correo de recuperación');
    }
  };

  const signOut = async () => {
    try {
      if (!isAnonymous) {
        await firebaseSignOut(auth);
      }
      // Limpiar usuario anónimo si existe
      await AsyncStorage.removeItem('@anonymous_user');
      setProfile(null);
      setIsAnonymous(false);
    } catch (error: any) {
      throw new Error(error.message || 'Error al cerrar sesión');
    }
  };

  const checkProfileUpdateCooldown = async () => {
    const raw = await AsyncStorage.getItem(LAST_PROFILE_UPDATE_KEY);
    if (raw) {
      const lastUpdate = parseInt(raw, 10);
      const elapsed = Date.now() - lastUpdate;
      if (elapsed < PROFILE_UPDATE_COOLDOWN_MS) {
        const remaining = Math.ceil((PROFILE_UPDATE_COOLDOWN_MS - elapsed) / (24 * 60 * 60 * 1000));
        throw new Error(`Podrás volver a editar tu perfil en ${remaining} día${remaining !== 1 ? 's' : ''}.`);
      }
    }
  };

  const recordProfileUpdate = async () => {
    await AsyncStorage.setItem(LAST_PROFILE_UPDATE_KEY, Date.now().toString());
  };

  const updateProfile = async (name: string) => {
    if (!user?.uid) throw new Error('No hay sesión activa');
    const trimmed = name.trim();
    if (!trimmed) throw new Error('El nombre no puede estar vacío');
    await checkProfileUpdateCooldown();
    await setDoc(doc(db, 'users', user.uid), { name: trimmed }, { merge: true });
    await recordProfileUpdate();
    setProfile((prev) => (prev ? { ...prev, name: trimmed } : prev));
  };

  const updateUserProfile = async (updates: Partial<UserProfile>) => {
    if (!user?.uid) throw new Error('No hay sesión activa');
    await checkProfileUpdateCooldown();
    await setDoc(doc(db, 'users', user.uid), updates, { merge: true });
    await recordProfileUpdate();
    setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
  };

  const continueAsGuest = async () => {
    try {
      const guestProfile = createGuestProfile();
      await AsyncStorage.setItem('@anonymous_user', JSON.stringify(guestProfile));
      setProfile(guestProfile);
      setIsAnonymous(true);
      setLoading(false);
    } catch (error) {
      console.error('Error creando perfil de invitado:', error);
      throw error;
    }
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      profile, 
      loading, 
      isAnonymous,
      signIn,
      signUp,
      resetPassword,
      signOut,
      continueAsGuest,
      updateProfile,
      updateUserProfile,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }
  return context;
}
