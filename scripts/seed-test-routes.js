/**
 * Completa en Supabase las dos rutas de la prueba piloto: David ⇄ Boquete y David ⇄ San Carlitos.
 *
 * Solo AÑADE lo que falta, derivándolo del sentido que ya está cargado (mismas paradas en orden
 * inverso). No toca filas existentes ni inventa tarifas u horarios que no estén ya en la base.
 *
 *   node scripts/seed-test-routes.js           # muestra qué haría
 *   node scripts/seed-test-routes.js --apply   # escribe (requiere SUPABASE_SERVICE_ROLE_KEY)
 *   node scripts/seed-test-routes.js --undo    # borra lo que este script creó
 *
 * Después: node scripts/regenerate-route-polylines.js (traza por carretera las de San Carlitos;
 * no usar --force, que volvería a enrutar David - Boquete parada a parada).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const env = Object.fromEntries(
  fs
    .readFileSync(path.resolve(__dirname, '..', '.env'), 'utf8')
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')])
);
const URL_BASE = `${env.EXPO_PUBLIC_SUPABASE_URL.replace(/\/$/, '')}/rest/v1`;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY || env.EXPO_PUBLIC_SUPABASE_KEY;
const APPLY = process.argv.includes('--apply');
const UNDO = process.argv.includes('--undo');

const ROUTE = {
  boqueteDavid: 'a9fe74b8-714f-476d-bf0c-8fec173385cd',
  davidBoquete: '2d0fc0e6-d1dc-4d17-b96b-0f5ee7cfb530',
  davidSanCarlitos: '80a750d7-31d7-4dbb-a8dc-ab415e07ad2b',
  // Identificador fijo para que ejecutar dos veces no duplique la ruta.
  sanCarlitosDavid: '5a17c0de-0000-4a1d-9e8f-5ca21170da71',
};

async function request(method, resource, body) {
  const response = await fetch(`${URL_BASE}/${resource}`, {
    method,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${resource} → HTTP ${response.status}: ${text}`);
  return text ? JSON.parse(text) : [];
}

const select = (table, filter) => request('GET', `${table}?select=*&${filter}`);

async function insert(table, rows, label) {
  if (rows.length === 0) return;
  console.log(`${APPLY ? 'Insertando' : '[simulación] Insertaría'} ${rows.length} fila(s) en ${table}: ${label}`);
  if (APPLY) await request('POST', table, rows);
}

function decodePolyline(encoded) {
  let index = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  const points = [];
  while (index < encoded.length) {
    lat += next();
    lng += next();
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

const toRadians = (degrees) => (degrees * Math.PI) / 180;

const meters = (a, b) =>
  6371000 * Math.hypot(toRadians(b[1] - a[1]) * Math.cos(toRadians((a[0] + b[0]) / 2)), toRadians(b[0] - a[0]));

/**
 * Traza por carretera el recorrido de otra polyline en sentido contrario. No basta con invertirla:
 * en calzadas separadas y calles de un solo sentido quedaría sobre el carril opuesto y el cálculo de
 * llegada daría rodeos. Se toman puntos de paso cada 3 km, desplazados 15 m al carril derecho y con
 * su rumbo, para que el enrutador siga el mismo camino por el lado correcto.
 */
async function routeOppositeDirection(encoded) {
  const line = decodePolyline(encoded).reverse();
  const waypoints = [{ point: line[0], bearing: '' }];
  let travelled = 0;
  for (let i = 1; i < line.length - 1; i += 1) {
    travelled += meters(line[i - 1], line[i]);
    if (travelled < 3000 || meters(line[i], line[i + 1]) <= 15) continue;
    const [lat, lng] = line[i];
    const heading = Math.atan2((line[i + 1][1] - lng) * Math.cos(toRadians(lat)), line[i + 1][0] - lat);
    const right = heading + Math.PI / 2;
    waypoints.push({
      point: [lat + (Math.cos(right) * 15) / 111320, lng + (Math.sin(right) * 15) / (111320 * Math.cos(toRadians(lat)))],
      bearing: `${Math.round((heading * 180) / Math.PI + 360) % 360},45`,
    });
    travelled = 0;
  }
  waypoints.push({ point: line[line.length - 1], bearing: '' });

  const query = new URLSearchParams({
    overview: 'full',
    geometries: 'polyline',
    continue_straight: 'true',
    bearings: waypoints.map((w) => w.bearing).join(';'),
  });
  const coordinates = waypoints.map((w) => `${w.point[1]},${w.point[0]}`).join(';');
  const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordinates}?${query}`);
  const data = await response.json();
  if (data.code !== 'Ok') throw new Error(`OSRM: ${data.code}`);
  return data.routes[0].geometry;
}

/** Paradas del sentido contrario, renumeradas desde 1. */
const reverseStops = (stops, routeId) =>
  [...stops]
    .sort((a, b) => b.stop_order - a.stop_order)
    .map((stop, index) => ({ route_id: routeId, stop_id: stop.stop_id, stop_order: index + 1 }));

async function undo() {
  for (const table of ['route_stops', 'fares', 'schedules']) {
    await request('DELETE', `${table}?route_id=in.(${ROUTE.davidBoquete},${ROUTE.sanCarlitosDavid})`);
  }
  await request('PATCH', `routes?id=eq.${ROUTE.davidBoquete}`, { polyline: null });
  await request('PATCH', `routes?id=eq.${ROUTE.davidSanCarlitos}`, { polyline: null });
  await request('DELETE', `routes?id=eq.${ROUTE.sanCarlitosDavid}`);
  console.log('Datos del piloto eliminados.');
}

async function main() {
  if (UNDO) return undo();

  // David → Boquete a partir de Boquete → David.
  const forward = await select('route_stops', `route_id=eq.${ROUTE.boqueteDavid}`);
  if ((await select('route_stops', `route_id=eq.${ROUTE.davidBoquete}`)).length === 0) {
    await insert('route_stops', reverseStops(forward, ROUTE.davidBoquete), 'paradas David - Boquete');
  }
  if ((await select('fares', `route_id=eq.${ROUTE.davidBoquete}`)).length === 0) {
    const last = Math.max(...forward.map((stop) => stop.stop_order));
    const fares = (await select('fares', `route_id=eq.${ROUTE.boqueteDavid}`)).map((fare) => ({
      route_id: ROUTE.davidBoquete,
      from_stop_seq: last + 1 - fare.to_stop_seq,
      to_stop_seq: last + 1 - fare.from_stop_seq,
      price_general: fare.price_general,
      price_student: fare.price_student,
    }));
    await insert('fares', fares, 'tarifas David - Boquete (espejo de las de vuelta)');
  }
  if ((await select('schedules', `route_id=eq.${ROUTE.davidBoquete}`)).length === 0) {
    const schedules = (await select('schedules', `route_id=eq.${ROUTE.boqueteDavid}`))
      .filter((schedule) => schedule.direction === 'David to Boquete')
      .map(({ direction, departure_times }) => ({ route_id: ROUTE.davidBoquete, direction, departure_times }));
    await insert('schedules', schedules, 'horario David → Boquete');
  }

  // Trazado a partir del de vuelta: enrutar parada a parada daba un rodeo de 30 km, porque las
  // paradas están registradas en el lado de bajada.
  const [source] = await select('routes', `id=eq.${ROUTE.boqueteDavid}`);
  const [target] = await select('routes', `id=eq.${ROUTE.davidBoquete}`);
  // Solo si falta: el trazado guardado se corrigió a mano sobre el terreno (Caimito y El Park-in)
  // y regenerarlo lo perdería.
  const polyline = target.polyline ? target.polyline : await routeOppositeDirection(source.polyline);
  if (target.polyline !== polyline) {
    console.log(`${APPLY ? 'Actualizando' : '[simulación] Actualizaría'} el trazado de David - Boquete`);
    if (APPLY) await request('PATCH', `routes?id=eq.${ROUTE.davidBoquete}`, { polyline });
  }

  // San Carlitos → David a partir de David → San Carlitos.
  const [outbound] = await select('routes', `id=eq.${ROUTE.davidSanCarlitos}`);
  if ((await select('routes', `id=eq.${ROUTE.sanCarlitosDavid}`)).length === 0) {
    await insert(
      'routes',
      [
        {
          id: ROUTE.sanCarlitosDavid,
          name: 'San Carlitos - David',
          origin: outbound.destination,
          destination: outbound.origin,
          origin_stop_id: outbound.destination_stop_id,
          destination_stop_id: outbound.origin_stop_id,
        },
      ],
      'ruta de regreso San Carlitos - David'
    );
  }
  if ((await select('route_stops', `route_id=eq.${ROUTE.sanCarlitosDavid}`)).length === 0) {
    const stops = await select('route_stops', `route_id=eq.${ROUTE.davidSanCarlitos}`);
    await insert('route_stops', reverseStops(stops, ROUTE.sanCarlitosDavid), 'paradas San Carlitos - David');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
