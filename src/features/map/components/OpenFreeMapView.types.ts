import type { MapCoordinate, RoutePoint, SelectedPlace } from '../types';

/**
 * Un tramo del viaje tal y como se DIBUJA: una polilínea con identidad propia, seleccionable desde
 * el mapa y desde el itinerario. Sustituye a los slots numerados de coordenadas (bus1/bus2/bus3 +
 * caminatas), que no permitían identificar ni colorear un tramo concreto.
 */
export interface TripMapSegment {
  /** Igual al `id` del `TripLeg`: es la clave de selección compartida entre mapa y panel. */
  id: string;
  kind: 'walk' | 'bus';
  /** Coordenadas de render: pueden venir recortadas por la animación de dibujado progresivo. */
  coordinates: MapCoordinate[];
  /**
   * Coordenadas completas del tramo, sin recortar por la animación. Los elementos que deben quedar
   * quietos (número de orden, indicadores de inicio/fin) se posicionan con estas, para que no se
   * desplacen mientras la línea se dibuja.
   */
  fullCoordinates?: MapCoordinate[];
  color: string;
  /** Número 1-based que ve el usuario, dibujado en el centro del tramo. */
  order: number;
  routeName?: string | null;
  startLabel?: string;
  endLabel?: string;
}

// Parada pública de una ruta: información segura para pasajeros/turistas (dónde subir/bajar).
// No revela la posición del bus, solo los puntos fijos de parada.
export interface MapStopMarker {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  order?: number;
}

export interface OpenFreeMapViewProps {
  initialCenter: MapCoordinate;
  // Encuadre fijo del mapa en un punto concreto con un zoom dado (nivel calle). Cuando se provee,
  // el mapa se centra ahí y NO auto-encuadra la ruta completa (útil en el detalle de ruta, donde
  // queremos centrar la primera parada). `zoom` sigue la escala de MapLibre (~16 = nivel calle).
  initialFocus?: { latitude: number; longitude: number; zoom: number } | null;
  location: { latitude: number; longitude: number } | null;
  // Trazado simple de UNA ruta (exploración de rutas, detalle de ruta). Para un viaje puerta a
  // puerta se usa `segments`, que sí distingue cada tramo.
  routeCoordinates?: MapCoordinate[];
  etaCoordinates?: MapCoordinate[];
  // Tramos del viaje activo, en orden de recorrido. Cuando viene con al menos un tramo, el trazado
  // del viaje se dibuja SOLO desde aquí y `routeCoordinates`/`etaCoordinates` se ignoran.
  segments?: TripMapSegment[];
  // Tramo actualmente seleccionado (desde el mapa o desde el itinerario): se resalta y el resto se
  // atenúa. `null` = ningún tramo seleccionado, todos al 100 %.
  selectedSegmentId?: string | null;
  // Toque del usuario sobre un tramo del viaje. Recibe el id del tramo, no una coordenada.
  onSegmentPress?: (segmentId: string) => void;
  // Coordenadas COMPLETAS de todos los tramos del viaje (sin recortar por la animación de
  // dibujado progresivo), usadas solo para calcular el encuadre (fitToCoordinates/fitBounds). Si
  // no se provee, se usan las coordenadas de render (`routeCoordinates` + tramos) como antes. Se
  // separa del render para que el zoom a los bounds del viaje no vibre mientras el trazo se dibuja
  // progresivamente tramo por tramo.
  boundsCoordinates?: MapCoordinate[];
  // Paradas públicas de la ruta: se dibujan como puntos con su nombre (info para turistas).
  stops?: MapStopMarker[];
  // Parada actualmente seleccionada (p. ej. al tocarla en la lista o en el mapa): el mapa se
  // centra en ella con más zoom y su marcador cambia de color. `null` no mueve el mapa
  // (evita recentrar al deseleccionar).
  focusedStop?: { id: string; latitude: number; longitude: number } | null;
  // Id de la parada donde el pasajero debe BAJARSE del bus (viaje activo). Su punto entre las
  // paradas públicas (`stops`) se resalta con el mismo estilo/tamaño que las demás (visible a
  // cualquier zoom, igual que ellas), y cambia automáticamente si la parada de bajada cambia
  // (nueva sugerencia, ruta alternativa, etc.).
  alightStopId?: string | null;
  // Llamado al tocar una parada en el mapa, para sincronizar la selección con la lista de paradas.
  onStopPress?: (stopId: string) => void;
  selectedPlace: SelectedPlace | null;
  routeOrigin: RoutePoint | null;
  routeDestination: RoutePoint | null;
  // Etiqueta que reemplaza el título por defecto del marcador `routeDestination` (p. ej. "Bájate
  // aquí" cuando ese punto es la parada de bajada de un viaje activo, no un destino final ni la
  // última parada genérica de una ruta en modo exploración).
  routeDestinationLabel?: string | null;
  manualOrigin?: { latitude: number; longitude: number } | null;
  manualDestination?: { latitude: number; longitude: number } | null;
  passengerPoint?: MapCoordinate | null;
  onRegionChange?: (region: {
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  }) => void;
  onMapClick?: (coordinate: { latitude: number; longitude: number }) => void;
  // Gesto de arrastre/zoom del usuario sobre el mapa (para colapsar el buscador estilo Waze).
  onInteractionStart?: () => void;
  onInteractionEnd?: () => void;
  // Radio invisible de polyline (ida/vuelta): al activarse, renderiza un área
  // invisible más ancha detrás de la línea visible para capturar toques cerca de la ruta.
  enablePolylineHitArea?: boolean;
  // Llamado cuando el usuario toca el área de la polyline de ruta.
  onPolylineTap?: (coordinate: { latitude: number; longitude: number }) => void;
}

export interface OpenFreeMapHandle {
  centerOnUser: () => void;
  /** Encuadra un conjunto de coordenadas (p. ej. el tramo elegido en el itinerario). */
  fitToCoordinates: (coordinates: MapCoordinate[], options?: { padding?: number }) => void;
}
