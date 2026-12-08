import type { Incident } from '../../../services/incidentService';
import { isRenderableCoordinate } from '../../../utils/geo';

/**
 * Incidentes que se pueden enseñar ahora: activos y sin vencer. Se vuelve a comprobar en el
 * cliente porque la lista en caché puede sobrevivir a la expiración (p. ej. sin conexión).
 */
export function getVisibleIncidents(incidents: Incident[], nowMs: number): Incident[] {
  return incidents.filter(
    (incident) => incident.status === 'active' && !(Date.parse(incident.expiresAt) <= nowMs)
  );
}

/** Incidentes con una posición que el mapa puede pintar sin caerse. */
export function getMappableIncidents(incidents: Incident[]): Incident[] {
  return incidents.filter(
    (incident) =>
      incident.lat != null &&
      incident.lng != null &&
      isRenderableCoordinate({ latitude: Number(incident.lat), longitude: Number(incident.lng) })
  );
}
