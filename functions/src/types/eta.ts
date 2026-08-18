export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Origen del cálculo, de mayor a menor confianza. Ver `modules/eta/traffic-provider.ts`. */
export type ETASource = "traffic" | "route" | "estimate";

export interface CalculateETARequest {
  busLocation: LatLng;
  stopLocation: LatLng;
  /**
   * Polilínea codificada del trazado de la ruta activa. Sin ella el ETA se calcula por ruteo libre
   * bus→parada, que casi nunca coincide con el recorrido obligado del bus.
   */
  routePolyline?: string;
  /** Paradas de la ruta entre el bus y la parada de abordaje; se usan para sumar tiempo de detención. */
  stopsAheadCount?: number;
  /** Identificador de la ruta activa; entra en la clave de caché. */
  routeId?: string;
}

export interface ETAResult {
  durationSeconds: number;
  durationText: string;
  distanceMeters: number;
  distanceText: string;
  polyline: string;
  startAddress: string;
  endAddress: string;
  // Duración sin ajuste de tráfico y factor aplicado. Permiten al cliente
  // colorear el ETA por condiciones de tráfico (ratio durationSeconds/freeFlowDurationSeconds).
  freeFlowDurationSeconds: number;
  trafficFactor: number;
  /** Proveedor que resolvió el cálculo; alimenta el indicador de confianza de la UI. */
  source: ETASource;
  /** true cuando el bus ya rebasó la parada de abordaje sobre el trazado: no hay ETA válido. */
  busPassed?: boolean;
  /** Instante del cálculo (epoch ms). El cliente ancla aquí la cuenta atrás y la hora de llegada. */
  calculatedAtMs: number;
}
