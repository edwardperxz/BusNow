import en from '../translations/en.json';
import es from '../translations/es.json';

export type Language = 'en' | 'es';

const translations = { en, es };

// Idioma activo para el código que no puede usar `useSettings()`: servicios, errores y avisos del
// sistema. Lo mantiene al día `SettingsProvider`.
let currentLanguage: Language = 'es';

export function setCurrentLanguage(language: Language): void {
  currentLanguage = language;
}

/** Texto de `src/translations` en el idioma activo; `{nombre}` se sustituye con `vars`. */
export function translate(key: string, vars?: Record<string, string | number>): string {
  let value: any = translations[currentLanguage];
  for (const part of key.split('.')) {
    value = value?.[part];
    if (value === undefined) break;
  }

  const text: string = value || key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}
