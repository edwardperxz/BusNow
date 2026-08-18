import { useSettings } from '../context/SettingsContext';
import type { PreferenceMode } from '../context/SettingsContext';

export type { PreferenceMode };

/**
 * Acceso al modo de visualización de la pantalla principal ('eta_only' | 'map_only' | 'both').
 *
 * La preferencia se persiste SOLO en AsyncStorage (clave `@BusNow:preferenceMode`), nunca en
 * Firebase/Supabase. La fuente de verdad y la persistencia viven en `SettingsContext`, por lo que
 * cualquier cambio (p. ej. desde Configuración) se refleja de inmediato en todas las pantallas
 * que usen este hook, sin reiniciar la app. El valor por defecto es `'both'`.
 */
export function usePreferenceMode(): {
  preferenceMode: PreferenceMode;
  setPreferenceMode: (mode: PreferenceMode) => Promise<void>;
} {
  const { preferenceMode, setPreferenceMode } = useSettings();
  return { preferenceMode, setPreferenceMode };
}

export default usePreferenceMode;
