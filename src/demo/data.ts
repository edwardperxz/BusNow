// Copia de los datos públicos de transporte (rutas, paradas, tarifas y horarios) para la demo.
import snapshot from './snapshot.json';
import { decodePolyline } from '../utils/polyline';

export const DEMO_TABLES = snapshot as unknown as Record<string, Array<Record<string, any>>>;

const paths = new Map(
  DEMO_TABLES.routes.map((route) => [String(route.id), route.polyline ? decodePolyline(route.polyline) : []])
);

export const DEMO_ROUTE_IDS = [...paths.keys()];

export function demoRoutePath(routeId: string) {
  return paths.get(routeId) ?? [];
}

/** El pasajero de la demo está en David, junto a Jorón Zebede: quien la visite no está en Chiriquí. */
export const DEMO_USER_LOCATION = { latitude: 8.4515, longitude: -82.4216 };
