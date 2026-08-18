/**
 * Retrocompatibilidad: `useFavorites` vive ahora en `FavoritesContext`, que mantiene
 * un único listener de Firestore para toda la app. Este archivo re-exporta el hook y
 * sus tipos para no romper imports existentes.
 */
export {
  useFavorites,
  FavoritesProvider,
  type FavoriteRoute,
  type FavoriteOptions,
  type FavoritesContextValue,
} from '../../../context/FavoritesContext';
