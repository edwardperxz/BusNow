import { AppScreen } from '../types/navigation';

export type ProductSectionId =
  | 'core'
  | 'mobility'
  | 'account'
  | 'driver';

export interface ProductScreenDefinition {
  id: string;
  section: ProductSectionId;
  title: string;
  status: 'implemented' | 'in-progress' | 'planned';
  requiresAuth?: boolean;
  allowedRoles?: Array<'passenger' | 'driver' | 'admin'>;
}

export const PRODUCT_SCREENS: ProductScreenDefinition[] = [
  { id: 'home', section: 'core', title: 'Inicio', status: 'implemented' },
  { id: 'map', section: 'mobility', title: 'Mapa en tiempo real', status: 'implemented' },
  { id: 'routes', section: 'mobility', title: 'Rutas', status: 'implemented' },
  { id: 'route-detail', section: 'mobility', title: 'Detalle de ruta', status: 'implemented' },
  { id: 'settings', section: 'account', title: 'Configuracion', status: 'implemented' },
  { id: 'login', section: 'account', title: 'Iniciar sesion', status: 'implemented' },
  { id: 'register', section: 'account', title: 'Registro', status: 'implemented' },
  {
    id: 'driver-dashboard',
    section: 'driver',
    title: 'Panel conductor',
    status: 'implemented',
    requiresAuth: true,
    allowedRoles: ['driver'],
  },
  { id: 'favorites', section: 'mobility', title: 'Favoritos', status: 'implemented', requiresAuth: true },
  { id: 'search-history', section: 'account', title: 'Historial', status: 'implemented' },
  { id: 'profile', section: 'account', title: 'Perfil', status: 'implemented', requiresAuth: true },
  { id: 'faq', section: 'account', title: 'Preguntas frecuentes', status: 'implemented' },
  { id: 'privacy', section: 'account', title: 'Política de privacidad', status: 'implemented' },
  { id: 'terms', section: 'account', title: 'Términos de uso', status: 'implemented' },
];

/** Item individual del sidebar */
export interface NavItem {
  key: AppScreen | 'login' | 'logout' | 'exit-driver-mode';
  label: string;
  /** Nombre de Ionicon (de @expo/vector-icons) */
  icon: string;
  /** Tint del icono y fondo activo */
  color: string;
  /** Subtítulo descriptivo bajo el label */
  hint?: string;
}

/** Sección agrupada del sidebar */
export interface NavSection {
  title: string;
  /** Roles que pueden ver esta sección. undefined = todos */
  visibleFor?: Array<'passenger' | 'driver' | 'admin' | 'anonymous'>;
  items: NavItem[];
}

/**
 * Sidebar para pasajeros (todos los usuarios fuera del modo conductor).
 * Incluye switch a modo conductor si el rol es driver.
 */
export const PASSENGER_NAV_SECTIONS: NavSection[] = [
  {
    title: 'Navegación',
    visibleFor: ['passenger', 'driver', 'admin', 'anonymous'],
    items: [
      {
        key: 'map',
        label: 'Mapa en Tiempo Real',
        icon: 'map-outline',
        color: '#2196F3',
        hint: 'Seguimiento GPS en vivo',
      },
      {
        key: 'routes',
        label: 'Rutas de Buses',
        icon: 'bus-outline',
        color: '#FF9800',
        hint: 'Todas las líneas disponibles',
      },
    ],
  },
  {
    title: 'Sesión',
    visibleFor: ['anonymous'],
    items: [
      {
        key: 'login',
        label: 'Iniciar sesión',
        icon: 'log-in-outline',
        color: '#673AB7',
        hint: 'Accede a tu cuenta',
      },
    ],
  },
  {
    title: 'Mi Cuenta',
    visibleFor: ['passenger', 'driver', 'admin'],
    items: [
      {
        key: 'favorites',
        label: 'Favoritos',
        icon: 'star-outline',
        color: '#FFC107',
        hint: 'Rutas guardadas',
      },
      {
        key: 'search-history',
        label: 'Historial',
        icon: 'time-outline',
        color: '#78909C',
        hint: 'Búsquedas recientes',
      },
      {
        key: 'profile',
        label: 'Mi Perfil',
        icon: 'person-outline',
        color: '#00897B',
        hint: 'Cuenta y preferencias',
      },
      {
        key: 'settings',
        label: 'Configuración',
        icon: 'settings-outline',
        color: '#607D8B',
        hint: 'Idioma, tema y notificaciones',
      },
    ],
  },
  {
    title: 'Conductor',
    visibleFor: ['driver'],
    items: [
      {
        key: 'driver',
        label: 'Activar Modo Conductor',
        icon: 'car-outline',
        color: '#4CAF50',
        hint: 'Inicia el servicio de rastreo',
      },
    ],
  },
];

/**
 * Sidebar para modo conductor activo.
 * Diseño enfocado y honesto: el menú solo se abre con el servicio DETENIDO
 * (ver `DriverDashboardPanel`), así que agrupa el panel operativo, los ajustes
 * de la cuenta/ayuda y las acciones de sesión — sin saturar al conductor.
 */
export const DRIVER_NAV_SECTIONS: NavSection[] = [
  {
    title: 'Operación',
    items: [
      {
        key: 'driver',
        label: 'Panel de Servicio',
        icon: 'speedometer-outline',
        color: '#FF9800',
        hint: 'Inicia o detén tu servicio',
      },
    ],
  },
  {
    title: 'Cuenta y ayuda',
    items: [
      {
        key: 'settings',
        label: 'Configuración',
        icon: 'settings-outline',
        color: '#607D8B',
        hint: 'Idioma, tema y notificaciones',
      },
      {
        key: 'faq',
        label: 'Preguntas frecuentes',
        icon: 'help-circle-outline',
        color: '#2196F3',
        hint: 'Resuelve tus dudas',
      },
    ],
  },
  {
    title: 'Sesión',
    items: [
      {
        key: 'exit-driver-mode',
        label: 'Salir de Modo Conductor',
        icon: 'exit-outline',
        color: '#4CAF50',
        hint: 'Volver a la vista de pasajero',
      },
      {
        key: 'logout',
        label: 'Cerrar Sesión',
        icon: 'log-out-outline',
        color: '#F44336',
        hint: 'Finalizar tu sesión',
      },
    ],
  },
];

/** Tipo heredado para compatibilidad con código antiguo */
export type NavigationItem = NavItem;

/**
 * Items heredados de compatibilidad para código que aún usa PRIMARY_NAV_ITEMS.
 * Ya no contienen emojis; usan nombres de Ionicon.
 */
export const PRIMARY_NAV_ITEMS: NavigationItem[] = [
  {
    key: 'map',
    label: 'Mapa en Tiempo Real',
    icon: 'map-outline',
    color: '#2196F3',
    hint: 'Seguimiento GPS',
  },
  {
    key: 'routes',
    label: 'Rutas de Buses',
    icon: 'bus-outline',
    color: '#FF9800',
    hint: 'Todas las lineas',
  },
  {
    key: 'home',
    label: 'Inicio',
    icon: 'home-outline',
    color: '#4CAF50',
    hint: 'Informacion',
  },
  {
    key: 'driver',
    label: 'Panel Conductor',
    icon: 'car-outline',
    color: '#4CAF50',
    hint: 'Herramientas del bus',
  },
  {
    key: 'login',
    label: 'Iniciar Sesion',
    icon: 'log-in-outline',
    color: '#673AB7',
    hint: 'Acceso de cuenta',
  },
  {
    key: 'favorites',
    label: 'Favoritos',
    icon: 'star-outline',
    color: '#FFC107',
    hint: 'Rutas guardadas',
  },
  {
    key: 'profile',
    label: 'Mi Perfil',
    icon: 'person-outline',
    color: '#00897B',
    hint: 'Cuenta y preferencias',
  },
  {
    key: 'logout',
    label: 'Cerrar Sesion',
    icon: 'log-out-outline',
    color: '#F44336',
    hint: 'Salir de la cuenta',
  },
];

/**
 * Aplanar todas las secciones en una sola lista de items.
 * Útil para búsquedas rápidas por key.
 */
export function flattenNavSections(sections: NavSection[]): NavItem[] {
  return sections.flatMap((s) => s.items);
}
