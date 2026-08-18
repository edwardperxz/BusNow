import { MapCoordinate, RoutePoint, SelectedPlace } from '../types';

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
  routeCoordinates: MapCoordinate[];
  etaCoordinates: MapCoordinate[];
  // Segundo tramo de bus (viaje con 1 o 2 trasbordos): ruta desde la primera parada de trasbordo
  // hasta la siguiente bajada. Vacío en un viaje directo.
  transferRouteCoordinates?: MapCoordinate[];
  // Tercer tramo de bus (solo con 2 trasbordos): ruta desde la segunda parada de trasbordo hasta
  // la bajada final. Vacío si el viaje tiene 0 o 1 trasbordo.
  secondTransferRouteCoordinates?: MapCoordinate[];
  // Tramo a pie desde la ubicación actual hasta la parada donde se aborda el bus.
  originWalkCoordinates?: MapCoordinate[];
  // Caminatas ENTRE tramos de bus (trasbordo a pie, cuando las rutas no comparten la misma
  // parada): una entrada por trasbordo caminado, en orden (máx. 2). Vacía cuando el trasbordo es
  // en la misma parada o no hay trasbordo.
  transferWalkCoordinates?: MapCoordinate[][];
  // Números de orden ubicados en el centro de cada tramo trazado del viaje.
  legLabels?: Array<{ latitude: number; longitude: number; order: number }>;
  // Indicador de inicio/fin por cada tramo del viaje activo (mismo estilo visual que el marcador de
  // "bájate aquí": un punto con borde de color), coloreado con el color propio de ESE tramo. Permite
  // ver de un vistazo dónde empieza y termina cada tramo (caminata o bus), no solo el destino final.
  tripSegmentMarkers?: Array<{ id: string; color: string; start: MapCoordinate; end: MapCoordinate }>;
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
}
