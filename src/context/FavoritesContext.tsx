import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  deleteDoc,
  doc,
} from 'firebase/firestore';
import { db } from '../services/firebaseApp';
import { useAuth } from './AuthContext';
import { translate } from '../services/i18n';

export interface FavoriteRoute {
  id: string;
  routeId: string;
  routeName: string;
  /** Código corto de la ruta (ej. "R1"), si existe. */
  routeCode?: string | null;
  /** Terminal/parada de origen legible. */
  originLabel?: string | null;
  boardingStopId?: string | null;
  boardingStopName?: string | null;
  destinationLabel?: string | null;
  addedAt: number;
}

/** Datos opcionales que enriquecen la tarjeta del favorito. */
export interface FavoriteOptions {
  routeCode?: string;
  originLabel?: string;
  boardingStopId?: string;
  boardingStopName?: string;
  destinationLabel?: string;
}

export interface FavoritesContextValue {
  favorites: FavoriteRoute[];
  loading: boolean;
  error: Error | null;
  /** True cuando hay un usuario autenticado (no invitado) capaz de guardar favoritos. */
  canFavorite: boolean;
  refetch: () => void;
  addFavorite: (routeId: string, routeName: string, options?: FavoriteOptions) => Promise<void>;
  removeFavorite: (favoriteId: string) => Promise<void>;
  isFavorite: (routeId: string) => boolean;
  toggleFavorite: (routeId: string, routeName: string, options?: FavoriteOptions) => Promise<void>;
}

const FavoritesContext = createContext<FavoritesContextValue | undefined>(undefined);

/**
 * Provee el estado de favoritos con un ÚNICO listener `onSnapshot` por usuario.
 * Antes cada consumidor (pantalla y barra de detalle) abría su propio listener,
 * duplicando lecturas de Firestore y desincronizando el estado del ícono.
 */
export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const { profile, isAnonymous } = useAuth();
  const uid = !isAnonymous && profile ? profile.uid : null;

  const [favorites, setFavorites] = useState<FavoriteRoute[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!uid) {
      setFavorites([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const q = query(collection(db, 'users', uid, 'favorites'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: FavoriteRoute[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FavoriteRoute, 'id'>),
        }));
        items.sort((a, b) => b.addedAt - a.addedAt);
        setFavorites(items);
        setError(null);
        setLoading(false);
      },
      (snapshotError) => {
        setError(
          snapshotError instanceof Error
            ? snapshotError
            : new Error(translate('system.favoritesLoadFailed')),
        );
        setLoading(false);
      },
    );

    return () => unsub();
  }, [uid, reloadKey]);

  const addFavorite = useCallback(
    async (routeId: string, routeName: string, options?: FavoriteOptions) => {
      if (!uid) return;
      try {
        await addDoc(collection(db, 'users', uid, 'favorites'), {
          routeId,
          routeName,
          addedAt: Date.now(),
          routeCode: options?.routeCode ?? null,
          originLabel: options?.originLabel ?? null,
          boardingStopId: options?.boardingStopId ?? null,
          boardingStopName: options?.boardingStopName ?? null,
          destinationLabel: options?.destinationLabel ?? null,
        });
      } catch (mutationError) {
        setError(
          mutationError instanceof Error
            ? mutationError
            : new Error(translate('system.favoriteAddFailed')),
        );
        throw mutationError;
      }
    },
    [uid],
  );

  const removeFavorite = useCallback(
    async (favoriteId: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'users', uid, 'favorites', favoriteId));
      } catch (mutationError) {
        setError(
          mutationError instanceof Error
            ? mutationError
            : new Error(translate('system.favoriteRemoveFailed')),
        );
        throw mutationError;
      }
    },
    [uid],
  );

  const isFavorite = useCallback(
    (routeId: string) => favorites.some((f) => f.routeId === routeId),
    [favorites],
  );

  const toggleFavorite = useCallback(
    async (routeId: string, routeName: string, options?: FavoriteOptions) => {
      const existing = favorites.find((f) => f.routeId === routeId);
      if (existing) {
        await removeFavorite(existing.id);
      } else {
        await addFavorite(routeId, routeName, options);
      }
    },
    [favorites, addFavorite, removeFavorite],
  );

  const refetch = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const value = useMemo<FavoritesContextValue>(
    () => ({
      favorites,
      loading,
      error,
      canFavorite: Boolean(uid),
      refetch,
      addFavorite,
      removeFavorite,
      isFavorite,
      toggleFavorite,
    }),
    [favorites, loading, error, uid, refetch, addFavorite, removeFavorite, isFavorite, toggleFavorite],
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

/** Consume el estado de favoritos. Requiere `FavoritesProvider` en el árbol. */
export function useFavorites(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext);
  if (!ctx) {
    throw new Error('useFavorites debe usarse dentro de un FavoritesProvider');
  }
  return ctx;
}
