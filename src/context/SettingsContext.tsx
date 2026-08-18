import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import en from '../translations/en.json';
import es from '../translations/es.json';

export type Language = 'en' | 'es';
export type Theme = 'light' | 'dark';
// Tipos de mapa soportados por el selector. Subconjunto de los `MapType` de react-native-maps
// (aplican SOLO en nativo, iOS/Android): en web (MapLibre) el mapa mantiene su estilo vectorial.
export type MapType = 'standard' | 'hybrid';

// Modo de visualización de la pantalla principal:
// - 'eta_only': solo el ETA (minimalista, ahorro de batería/datos).
// - 'map_only': solo el mapa interactivo completo.
// - 'both'    : ETA como principal + mapa completo bajo demanda (híbrido). Default.
export type PreferenceMode = 'eta_only' | 'map_only' | 'both';

// Clave de persistencia local del modo de visualización (solo AsyncStorage, nunca backend).
const PREFERENCE_MODE_KEY = '@BusNow:preferenceMode';
const DEFAULT_PREFERENCE_MODE: PreferenceMode = 'both';

interface SettingsContextType {
  language: Language;
  theme: Theme;
  mapType: MapType;
  preferenceMode: PreferenceMode;
  setLanguage: (lang: Language) => Promise<void>;
  setTheme: (theme: Theme) => Promise<void>;
  setMapType: (mapType: MapType) => Promise<void>;
  setPreferenceMode: (mode: PreferenceMode) => Promise<void>;
  t: (key: string) => string;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

const translations = { en, es };

export const SettingsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>('es');
  const [theme, setThemeState] = useState<Theme>('light');
  const [mapType, setMapTypeState] = useState<MapType>('standard');
  const [preferenceMode, setPreferenceModeState] = useState<PreferenceMode>(DEFAULT_PREFERENCE_MODE);

  // Cargar configuraciones al iniciar
  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const savedLanguage = await AsyncStorage.getItem('app_language');
      const savedTheme = await AsyncStorage.getItem('app_theme');
      const savedMapType = await AsyncStorage.getItem('app_map_type');
      const savedPreferenceMode = await AsyncStorage.getItem(PREFERENCE_MODE_KEY);

      if (savedLanguage && (savedLanguage === 'en' || savedLanguage === 'es')) {
        setLanguageState(savedLanguage);
      }

      if (savedTheme && (savedTheme === 'light' || savedTheme === 'dark')) {
        setThemeState(savedTheme);
      }

      if (savedMapType && (savedMapType === 'standard' || savedMapType === 'hybrid')) {
        setMapTypeState(savedMapType);
      }

      if (
        savedPreferenceMode === 'eta_only' ||
        savedPreferenceMode === 'map_only' ||
        savedPreferenceMode === 'both'
      ) {
        setPreferenceModeState(savedPreferenceMode);
      }
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  };

  const setLanguage = async (lang: Language) => {
    try {
      await AsyncStorage.setItem('app_language', lang);
      setLanguageState(lang);
    } catch (error) {
      console.error('Error saving language:', error);
    }
  };

  const setTheme = async (newTheme: Theme) => {
    try {
      await AsyncStorage.setItem('app_theme', newTheme);
      setThemeState(newTheme);
    } catch (error) {
      console.error('Error saving theme:', error);
    }
  };

  const setMapType = async (newMapType: MapType) => {
    try {
      await AsyncStorage.setItem('app_map_type', newMapType);
      setMapTypeState(newMapType);
    } catch (error) {
      console.error('Error saving map type:', error);
    }
  };

  const setPreferenceMode = async (newMode: PreferenceMode) => {
    // El estado se actualiza primero para que el cambio en la UI sea inmediato (sin reiniciar la app).
    setPreferenceModeState(newMode);
    try {
      await AsyncStorage.setItem(PREFERENCE_MODE_KEY, newMode);
    } catch (error) {
      console.error('Error saving preference mode:', error);
    }
  };

  // Función de traducción
  const t = (key: string): string => {
    const keys = key.split('.');
    let value: any = translations[language];
    
    for (const k of keys) {
      value = value?.[k];
      if (value === undefined) break;
    }
    
    return value || key;
  };

  return (
    <SettingsContext.Provider value={{
      language,
      theme,
      mapType,
      preferenceMode,
      setLanguage,
      setTheme,
      setMapType,
      setPreferenceMode,
      t
    }}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = (): SettingsContextType => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};