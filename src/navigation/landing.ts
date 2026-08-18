import type { AuthenticatedUserRole } from '../context/AuthContext';
import type { AppMode, AppScreen } from '../types/navigation';

export interface LandingTarget {
  screen: AppScreen;
  mode: AppMode;
}

/**
 * Devuelve la pantalla de inicio según el rol autenticado.
 *
 * Regla clave: el admin es un pasajero más dentro de la app. El CRM solo es
 * accesible desde la web. Tanto driver como passenger como admin aterrizan
 * en la vista de pasajero (mapa). El driver activa el modo conductor a mano
 * desde el menú cuando va a iniciar su servicio. Así, reabrir la app nunca
 * lo mete directamente al panel de servicio.
 *
 * Lógica pura (sin dependencias de React Native) para poder testearla en Node.
 */
export function getLandingScreenForRole(role: AuthenticatedUserRole): LandingTarget {
  // Admin: mismo landing que passenger — el CRM solo existe en la web.
  // Driver y passenger: aterrizan en el mapa, en modo pasajero.
  return { screen: 'map', mode: 'passenger' };
}
