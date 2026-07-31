import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  deleteDoc,
  doc,
} from 'firebase/firestore';
import { db } from '../../../services/firebaseApp';

export interface FavoriteRoute {
  id: string;
  routeId: string;
  routeName: string;
  addedAt: number;
}

export function useFavorites(uid: string | null) {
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
        setError(snapshotError instanceof Error ? snapshotError : new Error('No se pudieron cargar favoritos'));
        setLoading(false);
      }
    );

    return () => unsub();
  }, [uid, reloadKey]);

  const addFavorite = useCallback(
    async (routeId: string, routeName: string) => {
      if (!uid) return;
      try {
        await addDoc(collection(db, 'users', uid, 'favorites'), {
          routeId,
          routeName,
          addedAt: Date.now(),
        });
      } catch (mutationError) {
        setError(mutationError instanceof Error ? mutationError : new Error('No se pudo agregar favorito'));
        throw mutationError;
      }
    },
    [uid]
  );

  const removeFavorite = useCallback(
    async (favoriteId: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'users', uid, 'favorites', favoriteId));
      } catch (mutationError) {
        setError(mutationError instanceof Error ? mutationError : new Error('No se pudo eliminar favorito'));
        throw mutationError;
      }
    },
    [uid]
  );

  const isFavorite = useCallback(
    (routeId: string) => favorites.some((f) => f.routeId === routeId),
    [favorites]
  );

  const toggleFavorite = useCallback(
    async (routeId: string, routeName: string) => {
      const existing = favorites.find((f) => f.routeId === routeId);
      if (existing) {
        await removeFavorite(existing.id);
      } else {
        await addFavorite(routeId, routeName);
      }
    },
    [favorites, addFavorite, removeFavorite]
  );

  const refetch = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  return { favorites, loading, error, refetch, addFavorite, removeFavorite, isFavorite, toggleFavorite };
}
