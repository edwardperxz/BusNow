// La app puede abrirse ya situada en un momento concreto, para mostrarla dentro del recorrido.
import { DEMO_TABLES } from './data';

export type DemoStart = 'search' | 'trip' | 'eta' | 'route';

const params = new URLSearchParams(globalThis.location?.search ?? '');

/** Incrustada en el recorrido: sin animación de entrada ni aviso de demo. */
export const DEMO_EMBED = params.has('embed');
export const DEMO_START = params.get('start') as DemoStart | null;

export const DEMO_FEATURED_ROUTE_ID = String(
  DEMO_TABLES.routes.find((route) => route.name === 'David - Boquete')?.id ?? ''
);

export const DEMO_DESTINATION = (() => {
  const stop = DEMO_TABLES.stops.find((item) => item.name === 'Terminal de Boquete');
  return { name: 'Terminal de Boquete', latitude: Number(stop?.lat), longitude: Number(stop?.lng) };
})();
