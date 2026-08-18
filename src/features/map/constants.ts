import { MapRegion } from './types';

// Terminal de Transporte de David: fallback cuando no hay GPS disponible al arrancar
// (coordenadas tomadas de la parada "Terminal de Buses" del dataset de rutas).
export const DAVID_TERMINAL_COORDINATES: MapRegion = {
  latitude: 8.4295,
  longitude: -82.4360,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

// Centro por defecto del mapa antes de resolver la ubicación del usuario: Terminal de David.
export const DEFAULT_MAP_COORDINATES: MapRegion = DAVID_TERMINAL_COORDINATES;

// Radio mínimo (en metros) para considerar que el destino está "sobre" la ruta de bus:
// si el destino queda a esta distancia o menos del trazado, se asume que está en la misma
// calle / al lado de la carretera y NO se dibuja tramo a pie (solo la ruta de bus).
// Cubre el ancho de la vía + acera + el desfase típico del pin del lugar en OSM.
export const SAME_STREET_RADIUS_METERS = 45;

// Radio (m) para considerar que el destino está "al lado de la parada" de bajada: si queda a esta
// distancia o menos, se toma la parada y NO se anuncia ni dibuja tramo a pie (el usuario ya está
// prácticamente en el destino al bajarse). Igualado a `SAME_STREET_RADIUS_METERS`: un valor más
// estricto generaba caminatas fantasma por el desfase típico entre la proyección del trazo vial y
// el pin del destino, aunque el destino estuviera claramente junto a la parada.
export const DESTINATION_RADIUS_METERS = SAME_STREET_RADIUS_METERS;

// Prefijo del id de un bus estático sintético (MVP): se coloca en el terminal de origen de la
// ruta activa cuando no hay buseros reales reportando, solo para poder calcular el ETA.
export const STATIC_BUS_ID_PREFIX = 'static-';
export const STATIC_BUS_LABEL = 'BUS';

// Estilos vectoriales del mapa Estándar en WEB (MapLibre GL).
// - Claro: OpenFreeMap "bright" (OSM, sin API key).
// - Oscuro: CARTO "dark-matter" (estilo GL gratuito, sin API key).
// Se alternan según el tema (claro/oscuro) elegido por el usuario en Ajustes.
export const OPENFREEMAP_STYLE_URL_LIGHT = 'https://tiles.openfreemap.org/styles/bright';
export const OPENFREEMAP_STYLE_URL_DARK = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

export const DARK_MAP_STYLE = [
  {
    elementType: 'geometry',
    stylers: [{ color: '#212121' }],
  },
  {
    elementType: 'labels.text.fill',
    stylers: [{ color: '#757575' }],
  },
  {
    featureType: 'administrative',
    elementType: 'geometry',
    stylers: [{ color: '#757575' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#757575' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.fill',
    stylers: [{ color: '#2c2c2c' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#17263c' }],
  },
];

// Anchos de polyline de ruta (en píxeles de pantalla).
// `ROUTE_POLYLINE_VISIBLE_WIDTH` es la línea de color que ve el usuario.
// `ROUTE_POLYLINE_HIT_AREA_WIDTH` es el área invisible que captura toques cerca de la ruta,
// permitiendo que una sola ruta sirva para ambos sentidos (ida/vuelta) sin rutas separadas.
export const ROUTE_POLYLINE_VISIBLE_WIDTH = 8;
export const ROUTE_POLYLINE_HIT_AREA_WIDTH = 40;

// Límites geográficos de Chiriquí, Panamá.
// Se usan para restringir el zoom del mapa y las búsquedas de lugares.
export const CHIRIQUI_BOUNDS = {
  // Esquina suroeste [lng, lat]
  southWest: { latitude: 7.8, longitude: -83.3 } as const,
  // Esquina noreste [lng, lat]
  northEast: { latitude: 8.8, longitude: -81.8 } as const,
};

// Zoom mínimo para que el usuario no pueda salir de Chiriquí al hacer zoom out.
// ~nivel provincial: muestra toda la provincia sin permitir ver otras.
export const MAP_MIN_ZOOM = 9;
// Zoom máximo: nivel calle detallado.
export const MAP_MAX_ZOOM = 18;

// Delta mínimo para react-native-maps: limita cuánto puede alejarse el usuario.
// latitudeDelta de ~1.0 cubre toda la provincia de Chiriquí.
export const MAP_MAX_DELTA = 1.2;

// Color propio de cada tramo posible del viaje (caminata inicial, hasta 3 buses, hasta 2
// caminatas de trasbordo, caminata final), usado tanto para la polyline del tramo como para los
// indicadores de inicio/fin de ese tramo — cada tramo es de un color distinto para que el
// pasajero identifique de un vistazo dónde empieza y termina cada parte del viaje.
export const TRIP_SEGMENT_COLORS = {
  originWalk: '#64748B',
  bus1: '#0EA5E9',
  transferWalk1: '#14B8A6',
  bus2: '#8B5CF6',
  transferWalk2: '#F97316',
  bus3: '#F59E0B',
  finalWalk: '#EC4899',
} as const;
