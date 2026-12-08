import type { MapRegion } from './types';

// Terminal de Transporte de David: fallback cuando no hay GPS disponible al arrancar
// (coordenadas de la parada "Terminal de David" del dataset de rutas; si se alejan de ella, el
// itinerario sin GPS empieza con una caminata que no existe).
export const DAVID_TERMINAL_COORDINATES: MapRegion = {
  latitude: 8.434742,
  longitude: -82.421831,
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

// Tramos a pie: cadena de PUNTOS redondos separados, como en Google Maps — no una línea a rayas.
// El punto se consigue con una línea gruesa de extremos redondeados y un trazo casi nulo, así que
// el "ancho" de la línea es en realidad el diámetro del punto.
export const WALK_LINE_WIDTH = 6;
export const WALK_LINE_SELECTED_WIDTH = 8;
// Separación entre puntos, en múltiplos del diámetro (misma proporción en todas las plataformas).
export const WALK_DOT_GAP_RATIO = 2;
// MapLibre interpreta `line-dasharray` en múltiplos del `line-width`: con un trazo casi nulo y
// `line-cap: round` solo quedan los dos casquetes redondeados, o sea un círculo.
export const WALK_DASH_WEB: number[] = [0.01, WALK_DOT_GAP_RATIO];

/**
 * Patrón punteado de la caminata para react-native-maps, en píxeles absolutos.
 *
 * El trazo depende de la plataforma porque cada motor de mapas remata las rayas a su manera:
 * - iOS (MapKit) aplica `lineCap: round` también a cada raya, así que con un trazo mínimo los
 *   casquetes forman el círculo completo.
 * - Android (Google Maps) dibuja las rayas del patrón a tope, sin remate: un trazo mínimo se vería
 *   como un hilo, así que se le da la longitud del grosor para que salga un punto cuadrado.
 */
export function getWalkDashPattern(platform: 'ios' | 'android' | string, width: number): number[] {
  const dash = platform === 'ios' ? 1 : width;
  return [dash, width * WALK_DOT_GAP_RATIO];
}

// Burbuja de tiempo/distancia que aparece al tocar un tramo. Los valores viven aquí porque cada
// plataforma la pinta con su propio motor (View nativa / nodo DOM) y sin una fuente común acaban
// desincronizadas.
export const SEGMENT_CALLOUT = {
  paddingHorizontal: 9,
  paddingVertical: 5,
  borderRadius: 8,
  fontSize: 12,
  background: '#FFFFFF',
  textColor: '#1F2937',
  /** Grosor de la barra de color del tramo, a la izquierda del texto. */
  accentWidth: 3,
} as const;

// Casing (borde) de los tramos de bus sobre el mapa claro. Sobre fondos oscuros: `MapTrace.casingOnDark`.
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

// Con una ruta entera en pantalla, sus veinte paradas se pisan y tapan el trazado: solo se pintan al
// acercarse. La de bajada y la seleccionada se ven siempre. Mismo umbral en web (zoom) y nativo (delta).
export const STOPS_MIN_ZOOM = 13.5;
export const STOPS_MAX_LATITUDE_DELTA = 0.05;

// Delta mínimo para react-native-maps: limita cuánto puede alejarse el usuario.
// latitudeDelta de ~1.0 cubre toda la provincia de Chiriquí.
export const MAP_MAX_DELTA = 1.2;

