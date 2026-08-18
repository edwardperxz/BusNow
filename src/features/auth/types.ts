export interface AuthNavigation {
  navigate: (screen: 'Login' | 'Register' | 'map' | 'privacy' | 'terms') => void;
  /** Regresa a la pantalla anterior según el historial de navegación. */
  goBack?: () => void;
}
