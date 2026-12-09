/**
 * Textos de los destinos de navegación. Los comparten el menú lateral (teléfono) y la barra superior
 * (web ancha), para que ambos digan exactamente lo mismo.
 */
export function navLabelKey(key: string, isInDriverMode: boolean): string | undefined {
  const keys: Record<string, string> = {
    map: 'menu.items.map.label',
    routes: 'menu.items.routes.label',
    login: 'menu.items.login.label',
    favorites: 'menu.items.favorites.label',
    'search-history': 'menu.items.history.label',
    profile: 'menu.items.profile.label',
    settings: 'menu.items.settings.label',
    driver: isInDriverMode ? 'menu.items.servicePanel.label' : 'menu.items.activateDriver.label',
    faq: 'menu.items.faq.label',
    'exit-driver-mode': 'menu.items.exitDriver.label',
    logout: 'menu.items.logout.label',
  };
  return keys[key];
}

export function navHintKey(key: string, isInDriverMode: boolean): string | undefined {
  const keys: Record<string, string> = {
    map: 'menu.items.map.hint',
    routes: 'menu.items.routes.hint',
    login: 'menu.items.login.hint',
    favorites: 'menu.items.favorites.hint',
    'search-history': 'menu.items.history.hint',
    profile: 'menu.items.profile.hint',
    settings: 'menu.items.settings.hint',
    driver: isInDriverMode ? 'menu.items.servicePanel.hint' : 'menu.items.activateDriver.hint',
    faq: 'menu.items.faq.hint',
    'exit-driver-mode': 'menu.items.exitDriver.hint',
    logout: 'menu.items.logout.hint',
  };
  return keys[key];
}
