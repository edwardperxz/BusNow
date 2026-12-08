import { supabase } from '../utils/supabase';

export type IncidentType = 'traffic' | 'obstruction' | 'accident';
export type IncidentStatus = 'active' | 'resolved' | 'expired';

export interface Incident {
  id: string;
  driverId: string;
  routeId: string | null;
  type: IncidentType;
  lat: number;
  lng: number;
  description: string | null;
  status: IncidentStatus;
  createdAt: string;
  expiresAt: string;
}

export interface IncidentInput {
  driverId: string;
  routeId?: string | null;
  type: IncidentType;
  lat: number;
  lng: number;
  description?: string | null;
}

/**
 * Reporta un incidente desde el conductor.
 * Retorna true si se guardó correctamente.
 */
export async function reportIncident(input: IncidentInput): Promise<boolean> {
  const client = supabase;
  if (!client) {
    console.warn('[incidents] Supabase no configurado');
    return false;
  }

  try {
    const { error } = await client.from('incidents').insert({
      driver_id: input.driverId,
      route_id: input.routeId ?? null,
      type: input.type,
      lat: input.lat,
      lng: input.lng,
      description: input.description ?? null,
    });

    if (error) {
      console.warn('[incidents] Error al reportar:', error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.warn('[incidents] Excepción al reportar:', e);
    return false;
  }
}

/**
 * Obtiene incidentes activos, opcionalmente filtrados por ruta. Excluye los expirados.
 * Lanza si no se pudo consultar: "sin incidentes" y "no hubo respuesta" no son lo mismo.
 */
export async function getActiveIncidents(routeId?: string | null): Promise<Incident[]> {
  const client = supabase;
  if (!client) throw new Error('incidents-unavailable');

  let query = client
    .from('incidents')
    .select('id, driver_id, route_id, type, lat, lng, description, status, created_at, expires_at')
    .eq('status', 'active')
    .gte('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(50);

  if (routeId) {
    query = query.eq('route_id', routeId);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  return (data ?? []).map((row: any) => ({
    id: row.id,
    driverId: row.driver_id,
    routeId: row.route_id,
    type: row.type as IncidentType,
    lat: row.lat,
    lng: row.lng,
    description: row.description,
    status: row.status as IncidentStatus,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }));
}

/**
 * Marca un incidente como resuelto (solo el conductor que lo creó o admin).
 */
export async function resolveIncident(incidentId: string): Promise<boolean> {
  const client = supabase;
  if (!client) return false;

  try {
    const { error } = await client
      .from('incidents')
      .update({ status: 'resolved' })
      .eq('id', incidentId);

    if (error) return false;
    return true;
  } catch {
    return false;
  }
}
