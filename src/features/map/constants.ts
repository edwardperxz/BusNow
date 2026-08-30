import type { MapRegion } from './types';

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
// Ancho extra de la polyline de bus cuando el tramo está seleccionado en el itinerario.
export const ROUTE_POLYLINE_SELECTED_WIDTH = 11;

// Trazo punteado de los tramos a pie. Se define UNA sola vez en píxeles y se derivan las dos
// unidades que exigen las plataformas: react-native-maps recibe píxeles absolutos, mientras que
// MapLibre interpreta `line-dasharray` en múltiplos del `line-width`. Sin esta derivación las
// caminatas se ven con un punteado distinto en web y en móvil.
export const WALK_LINE_WIDTH = 4;
export const WALK_LINE_SELECTED_WIDTH = 6;
export const WALK_DASH_PIXELS = { dash: 6, gap: 6 } as const;
export const WALK_DASH_NATIVE: number[] = [WALK_DASH_PIXELS.dash, WALK_DASH_PIXELS.gap];
export const WALK_DASH_WEB: number[] = [
  WALK_DASH_PIXELS.dash / WALK_LINE_WIDTH,
  WALK_DASH_PIXELS.gap / WALK_LINE_WIDTH,
];

// Casing (borde oscuro) de los tramos de bus: da contraste sobre cualquier fondo del mapa.
export const ROUTE_POLYLINE_CASING_COLOR = 'rgba(15,23,42,0.35)';
export const ROUTE_POLYLINE_CASING_EXTRA_WIDTH = 5;

// Opacidad de los tramos NO seleccionados cuando hay un tramo activo: atenuar el resto es lo que
// hace legible la selección.
export const SEGMENT_DIMMED_OPACITY = 0.45;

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

