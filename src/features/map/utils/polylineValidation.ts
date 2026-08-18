import { MapCoordinate } from '../types';
import { haversineDistanceMeters } from '../../../utils/geo';

// Valida que una polyline decodificada sea geográficamente coherente con las paradas de la ruta.
// Necesario porque algunas rutas tienen una `polyline` corrupta/placeholder en la base de datos
// (p. ej. puntos fuera de Panamá) o con desvíos locales (atajos por otras vías): en esos casos
// hay que ignorarla y re-trazar con OSRM pasando por las paradas reales.
//
// No basta un recuadro laxo: una polyline puede caer dentro del área de las paradas y aun así
// desviarse varios kilómetros del recorrido real. Por eso se exige que el trazado pase CERCA de
// (casi) todas las paradas — si el bus se detiene en una parada, la geometría debe rozarla.
export const POLYLINE_STOP_TOLERANCE_METERS = 250; // Un trazado correcto pasa a menos de esto de cada parada.
export const POLYLINE_STOP_COVERAGE = 0.85; // Fracción mínima de paradas que deben quedar cubiertas.

export function isDecodedPolylineNearStops(decoded: MapCoordinate[], stops: MapCoordinate[]): boolean {
  if (decoded.length < 2 || stops.length === 0) {
    return false;
  }

  let coveredStops = 0;
  for (const stop of stops) {
    let minDistance = Infinity;
    for (const point of decoded) {
      const distance = haversineDistanceMeters(stop, point);
      if (distance < minDistance) {
        minDistance = distance;
        if (minDistance <= POLYLINE_STOP_TOLERANCE_METERS) {
          break;
        }
      }
    }
    if (minDistance <= POLYLINE_STOP_TOLERANCE_METERS) {
      coveredStops += 1;
    }
  }

  // Se acepta solo si la polyline pasa cerca de la gran mayoría de las paradas.
  return coveredStops / stops.length >= POLYLINE_STOP_COVERAGE;
}
