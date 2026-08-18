/**
 * regenerate-route-polylines.js — Regenera la columna `polyline` de la tabla `routes`
 * en Supabase a partir de las paradas reales (route_stops → stops), trazando por
 * carretera con OSRM (servicio público OSM, sin API key).
 *
 * Motivación:
 *   Las polylines almacenadas estaban corruptas (decodificaban a puntos fuera de Panamá),
 *   por lo que al seleccionar una ruta se dibujaba en el lugar equivocado. Las paradas SÍ
 *   son correctas, así que este script recalcula cada polyline desde las paradas.
 *
 * Uso:
 *   node scripts/regenerate-route-polylines.js            # aplica los cambios
 *   node scripts/regenerate-route-polylines.js --dry-run  # solo muestra, no escribe
 *   node scripts/regenerate-route-polylines.js --force    # regenera incluso las válidas
 *
 * Requisitos:
 *   - .env en la raíz con EXPO_PUBLIC_SUPABASE_URL.
 *   - Una clave con permiso de ESCRITURA. RLS normalmente bloquea la anon key, así que
 *     se recomienda definir SUPABASE_SERVICE_ROLE_KEY (en .env o como variable de entorno).
 *     Si no está, se intenta con EXPO_PUBLIC_SUPABASE_KEY (anon) y se avisa.
 *   - Node 18+ (usa fetch global).
 */

'use strict';

const path = require('path');
const fs = require('fs');

// ─── Cargar .env ─────────────────────────────────────────────────────────────
const projectRoot = path.resolve(__dirname, '..');

function loadEnv() {
  const envPath = path.join(projectRoot, '.env');
  if (!fs.existsSync(envPath)) {
    console.error('❌  No encontré .env — copia .env.example a .env y configura Supabase.');
    process.exit(1);
  }
  const env = {};
  fs.readFileSync(envPath, 'utf8')
    .split('\n')
    .forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) return;
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      env[key] = value;
    });
  return env;
}

const env = loadEnv();

const SUPABASE_URL = (env.EXPO_PUBLIC_SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const SERVICE_KEY = (env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const ANON_KEY = (env.EXPO_PUBLIC_SUPABASE_KEY || process.env.EXPO_PUBLIC_SUPABASE_KEY || '').trim();
const WRITE_KEY = SERVICE_KEY || ANON_KEY;

const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');

const OSRM_BASE_URL = 'https://router.project-osrm.org';
const MAX_WAYPOINTS = 25; // Límite práctico de longitud de URL del OSRM público.
const OSRM_DELAY_MS = 1200; // Cortesía con el servidor público entre peticiones.
const PANAMA_BOUNDS = { minLat: 7.0, maxLat: 9.8, minLng: -83.2, maxLng: -77.0 };

if (!SUPABASE_URL || !WRITE_KEY) {
  console.error('❌  Falta EXPO_PUBLIC_SUPABASE_URL o una clave de Supabase en .env');
  process.exit(1);
}

if (!SERVICE_KEY) {
  console.warn(
    '⚠️   No hay SUPABASE_SERVICE_ROLE_KEY: se usará la anon key. Si RLS bloquea las escrituras,\n' +
    '     define SUPABASE_SERVICE_ROLE_KEY en .env (Project Settings → API → service_role) y reintenta.\n'
  );
}

// ─── Utilidades ──────────────────────────────────────────────────────────────
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Decodifica una polyline (precisión 5) — solo para validar el resultado del OSRM.
function decodePolyline(str) {
  let index = 0;
  let lat = 0;
  let lng = 0;
  const coordinates = [];
  while (index < str.length) {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    result = 0;
    shift = 0;
    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    coordinates.push([lat / 1e5, lng / 1e5]);
  }
  return coordinates;
}

// Codifica coordenadas [lat,lng] a polyline (precisión 5) — para re-empaquetar tramos unidos.
function encodePolyline(coordinates) {
  const encodeValue = (value) => {
    let current = value < 0 ? ~(value << 1) : value << 1;
    let output = '';
    while (current >= 0x20) {
      output += String.fromCharCode((0x20 | (current & 0x1f)) + 63);
      current >>= 5;
    }
    output += String.fromCharCode(current + 63);
    return output;
  };

  let lastLat = 0;
  let lastLng = 0;
  return coordinates.reduce((encoded, [lat, lng]) => {
    const latE5 = Math.round(lat * 1e5);
    const lngE5 = Math.round(lng * 1e5);
    const chunk = encodeValue(latE5 - lastLat) + encodeValue(lngE5 - lastLng);
    lastLat = latE5;
    lastLng = lngE5;
    return encoded + chunk;
  }, '');
}

function isWithinPanama([latitude, longitude]) {
  return (
    latitude >= PANAMA_BOUNDS.minLat &&
    latitude <= PANAMA_BOUNDS.maxLat &&
    longitude >= PANAMA_BOUNDS.minLng &&
    longitude <= PANAMA_BOUNDS.maxLng
  );
}

function supabaseHeaders() {
  return {
    apikey: WRITE_KEY,
    Authorization: `Bearer ${WRITE_KEY}`,
    'Content-Type': 'application/json',
  };
}

async function supabaseSelect(table, query) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    headers: supabaseHeaders(),
  });
  if (!response.ok) {
    throw new Error(`GET ${table} → HTTP ${response.status}: ${await response.text()}`);
  }
  return response.json();
}

async function updateRoutePolyline(routeId, polyline) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/routes?id=eq.${encodeURIComponent(routeId)}`, {
    method: 'PATCH',
    headers: { ...supabaseHeaders(), Prefer: 'return=representation' },
    body: JSON.stringify({ polyline }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`PATCH routes → HTTP ${response.status}: ${text}`);
  }
  // Con RLS restrictiva, un 200 puede devolver [] (ninguna fila afectada).
  let rows = [];
  try {
    rows = JSON.parse(text);
  } catch {
    rows = [];
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('La actualización no afectó ninguna fila (¿RLS bloquea la escritura? Usa service_role).');
  }
}

// Pide a OSRM la geometría por carretera de un tramo (2..N waypoints), sin descartar ninguno.
async function fetchOsrmLeg(waypoints) {
  const coordinates = waypoints.map((point) => `${point.lng},${point.lat}`).join(';');
  const params = new URLSearchParams({
    alternatives: 'false',
    overview: 'full',
    steps: 'false',
    geometries: 'polyline',
    // Evita giros en U espurios en cada parada, causa habitual de desvíos del trazado.
    continue_straight: 'true',
  });
  const response = await fetch(`${OSRM_BASE_URL}/route/v1/driving/${coordinates}?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`OSRM → HTTP ${response.status}`);
  }
  const data = await response.json();
  const polyline = String(data && data.routes && data.routes[0] && data.routes[0].geometry ? data.routes[0].geometry : '');
  if (data.code !== 'Ok' || !polyline) {
    throw new Error(`OSRM code=${data.code || 'UNKNOWN'}`);
  }
  const distanceMeters = Math.round(data.routes[0].distance || 0);
  return { points: decodePolyline(polyline), distanceMeters };
}

// Traza usando TODAS las paradas. Si superan el límite de la URL del OSRM público,
// se divide en tramos con una parada de solapamiento y se concatenan las geometrías.
// Nunca se decima: descartar paradas hacía que OSRM tomara atajos por otras vías.
async function fetchRoadPolyline(waypoints) {
  const merged = [];
  let distanceMeters = 0;

  if (waypoints.length <= MAX_WAYPOINTS) {
    const leg = await fetchOsrmLeg(waypoints);
    return { polyline: encodePolyline(leg.points), distanceMeters: leg.distanceMeters };
  }

  let firstLeg = true;
  for (let start = 0; start < waypoints.length - 1; start += MAX_WAYPOINTS - 1) {
    const end = Math.min(start + MAX_WAYPOINTS, waypoints.length);
    const legWaypoints = waypoints.slice(start, end);
    if (legWaypoints.length < 2) break;

    const leg = await fetchOsrmLeg(legWaypoints);
    distanceMeters += leg.distanceMeters;
    // Descartar el primer punto de los tramos siguientes para no duplicar la parada de unión.
    merged.push(...(firstLeg ? leg.points : leg.points.slice(1)));
    firstLeg = false;

    if (end < waypoints.length) {
      await sleep(OSRM_DELAY_MS);
    }
  }

  if (merged.length < 2) {
    throw new Error('OSRM devolvió geometría vacía');
  }
  return { polyline: encodePolyline(merged), distanceMeters };
}

// Una polyline es "válida" si decodifica a ≥2 puntos y (casi) todos caen dentro de Panamá.
function isPolylinePlausible(polyline) {
  if (!polyline) return false;
  let decoded;
  try {
    decoded = decodePolyline(polyline);
  } catch {
    return false;
  }
  if (decoded.length < 2) return false;
  const inside = decoded.filter(isWithinPanama).length;
  return inside / decoded.length >= 0.8;
}

// ─── Proceso principal ───────────────────────────────────────────────────────
async function main() {
  console.log(`\n🔧  Regenerando polylines de rutas${DRY_RUN ? ' (DRY RUN — no se escribe)' : ''}${FORCE ? ' (FORCE)' : ''}\n`);

  const [routes, stops, routeStops] = await Promise.all([
    supabaseSelect('routes', 'select=id,name,polyline&order=name'),
    supabaseSelect('stops', 'select=id,lat,lng'),
    supabaseSelect('route_stops', 'select=route_id,stop_id,stop_order&order=route_id&order=stop_order'),
  ]);

  const stopsById = new Map(stops.map((stop) => [stop.id, stop]));
  const stopsByRoute = new Map();
  for (const routeStop of routeStops) {
    const list = stopsByRoute.get(routeStop.route_id) || [];
    list.push(routeStop);
    stopsByRoute.set(routeStop.route_id, list);
  }

  let updated = 0;
  let skippedValid = 0;
  let failed = 0;

  for (const route of routes) {
    const label = `${route.name} (${route.id})`;

    if (!FORCE && isPolylinePlausible(route.polyline)) {
      console.log(`✅  ${label} — la polyline actual ya es válida, se omite (usa --force para regenerar).`);
      skippedValid += 1;
      continue;
    }

    const ordered = (stopsByRoute.get(route.id) || [])
      .slice()
      .sort((a, b) => Number(a.stop_order) - Number(b.stop_order))
      .map((routeStop) => stopsById.get(routeStop.stop_id))
      .filter((stop) => stop && Number.isFinite(Number(stop.lat)) && Number.isFinite(Number(stop.lng)))
      .map((stop) => ({ lat: Number(stop.lat), lng: Number(stop.lng) }));

    if (ordered.length < 2) {
      console.warn(`⚠️   ${label} — solo ${ordered.length} parada(s) con coordenadas; no se puede trazar. Omitida.`);
      failed += 1;
      continue;
    }

    try {
      const { polyline, distanceMeters } = await fetchRoadPolyline(ordered);
      if (!isPolylinePlausible(polyline)) {
        console.warn(`⚠️   ${label} — OSRM devolvió una geometría fuera de Panamá; se omite por seguridad.`);
        failed += 1;
        continue;
      }

      const km = (distanceMeters / 1000).toFixed(1);
      if (DRY_RUN) {
        console.log(`📝  ${label} — se generaría polyline de ${ordered.length} paradas (~${km} km). [DRY RUN]`);
      } else {
        await updateRoutePolyline(route.id, polyline);
        console.log(`✅  ${label} — polyline actualizada desde ${ordered.length} paradas (~${km} km).`);
      }
      updated += 1;
    } catch (error) {
      console.error(`❌  ${label} — ${error.message}`);
      failed += 1;
    }

    await sleep(OSRM_DELAY_MS);
  }

  console.log('\n── Resumen ─────────────────────────────');
  console.log(`   Rutas procesadas: ${routes.length}`);
  console.log(`   ${DRY_RUN ? 'A regenerar' : 'Actualizadas'}: ${updated}`);
  console.log(`   Ya válidas (omitidas): ${skippedValid}`);
  console.log(`   Con errores: ${failed}`);
  console.log('────────────────────────────────────────\n');

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('\n❌  Error fatal:', error.message);
  process.exit(1);
});
