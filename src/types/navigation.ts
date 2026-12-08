/** Modo de la app: pasajero (app normal) o conductor (modo operativo) */
export type AppMode = 'passenger' | 'driver';

/** Pantallas accesibles en modo pasajero */
export type AppScreen = 'map' | 'routes' | 'home' | 'settings' | 'auth' | 'driver' | 'favorites' | 'profile' | 'search-history' | 'faq' | 'privacy' | 'terms' | 'notices' | 'support';

/**
 * Parámetros opcionales que una pantalla puede recibir al navegar.
 * `routeId` permite abrir el detalle de una ruta específica (p. ej. desde Favoritos).
 */
export interface NavigateParams {
  routeId?: string;
}

export interface AppNavigation {
  navigate: (screen: AppScreen, params?: NavigateParams) => void;
  /**
   * Regresa a la pantalla anterior según el historial de navegación.
   * Si no hay historial, cae en una pantalla por defecto sensata.
   */
  goBack?: () => void;
}
