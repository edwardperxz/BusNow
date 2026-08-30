/**
 * Repara en Supabase las paradas cuya longitud se guardó sin punto decimal
 * (p. ej. -8242429299521820 en lugar de -82.42429299521820), que es lo que cerraba la app en iOS:
 * `react-native-maps` recibe un punto fuera del planeta y revienta el mapa nativo sin dejar log.
 *
 * Uso:
 *   node --env-file=.env scripts/fix-stop-longitudes.mjs           # simulación, NO escribe
 *   node --env-file=.env scripts/fix-stop-longitudes.mjs --apply   # escribe de verdad
 *
 * Necesita SUPABASE_SERVICE_ROLE_KEY para saltarse RLS al escribir.
 */
import { createClient } from '@supabase/supabase-js';

const APPLY = process.argv.includes('--apply');
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_KEY;

if (!url || !key) {
  console.error('Faltan EXPO_PUBLIC_SUPABASE_URL y/o la clave de Supabase en .env');
  process.exit(1);
}
if (!process.env.SUPABASE_SERVICE_ROLE_KEY && APPLY) {
  console.error('Sin SUPABASE_SERVICE_ROLE_KEY la escritura la bloqueará RLS. Aborto.');
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });

/** Devuelve el valor con el punto decimal recolocado, o null si no se puede arreglar así. */
function restoreDecimal(value, limit) {
  let fixed = Number(value);
  if (!Number.isFinite(fixed)) {
    return null;
  }
  // Cada división por 10 mueve el punto un lugar; se para en cuanto el valor cae dentro del rango.
  for (let i = 0; i < 20 && Math.abs(fixed) > limit; i += 1) {
    fixed /= 10;
  }
  return Math.abs(fixed) <= limit ? fixed : null;
}

const { data: stops, error } = await supabase.from('stops').select('id,name,lat,lng');
if (error) {
  console.error('Supabase falló al leer las paradas:', error.message);
  process.exit(1);
}

const broken = (stops ?? []).filter(
  (stop) =>
    stop.lat !== null && stop.lng !== null && (Math.abs(Number(stop.lat)) > 90 || Math.abs(Number(stop.lng)) > 180)
);

if (broken.length === 0) {
  console.log('No hay paradas con coordenadas fuera de rango. Nada que hacer.');
  process.exit(0);
}

console.log(`${broken.length} parada(s) con coordenadas fuera de rango:\n`);

const plan = [];
for (const stop of broken) {
  const lat = Math.abs(Number(stop.lat)) > 90 ? restoreDecimal(stop.lat, 90) : Number(stop.lat);
  const lng = Math.abs(Number(stop.lng)) > 180 ? restoreDecimal(stop.lng, 180) : Number(stop.lng);
  if (lat === null || lng === null) {
    console.log(`  ✗ ${stop.name} [${stop.id}] (${stop.lat}, ${stop.lng}) → no se arregla moviendo el punto decimal; corrígela a mano.`);
    continue;
  }
  // Chiriquí queda alrededor de 8.4 N, -82.4 W: si el arreglo cae lejos de ahí, mejor revisarlo a mano.
  const sospechosa = Math.abs(lat - 8.5) > 1.5 || Math.abs(lng + 82.4) > 1.5;
  console.log(
    `  ${sospechosa ? '?' : '✓'} ${stop.name} [${stop.id}]\n      antes: (${stop.lat}, ${stop.lng})\n      ahora: (${lat}, ${lng})${sospechosa ? '   ⚠️ queda fuera de Chiriquí, revísala' : ''}`
  );
  plan.push({ id: stop.id, name: stop.name, lat, lng });
}

if (plan.length === 0) {
  process.exit(1);
}

if (!APPLY) {
  console.log(`\nSimulación: no se escribió nada. Vuelve a lanzarlo con --apply para aplicar ${plan.length} cambio(s).`);
  process.exit(0);
}

let escritas = 0;
for (const stop of plan) {
  const { error: updateError } = await supabase
    .from('stops')
    .update({ lat: stop.lat, lng: stop.lng })
    .eq('id', stop.id);
  if (updateError) {
    console.error(`  ✗ ${stop.name}: ${updateError.message}`);
    continue;
  }
  escritas += 1;
}

console.log(`\n${escritas}/${plan.length} parada(s) corregidas en Supabase.`);
process.exit(escritas === plan.length ? 0 : 1);
