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
 * Después: node scripts/regenerate-route-polylines.js (traza por carretera las de San Carlitos).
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

/** Recorre una polyline codificada (precisión 5) en sentido contrario. */
function reversePolyline(encoded) {
  let index = 0;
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
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    lat += next();
    lng += next();
    points.push([lat, lng]);
  }

  const encode = (value) => {
    let current = value < 0 ? ~(value << 1) : value << 1;
    let output = '';
    while (current >= 0x20) {
      output += String.fromCharCode((0x20 | (current & 0x1f)) + 63);
      current >>= 5;
    }
    return output + String.fromCharCode(current + 63);
  };
  let previous = [0, 0];
  return points.reverse().reduce((output, point) => {
    const chunk = encode(point[0] - previous[0]) + encode(point[1] - previous[1]);
    previous = point;
    return output + chunk;
  }, '');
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

  // El trazado validado de la vuelta, invertido: enrutar parada a parada daba un rodeo de 30 km.
  const [source] = await select('routes', `id=eq.${ROUTE.boqueteDavid}`);
  const [target] = await select('routes', `id=eq.${ROUTE.davidBoquete}`);
  const polyline = reversePolyline(source.polyline);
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
