/**
 * Prueba de RENDIMIENTO del trazado de la ruta al destino: exporta la web con el entry
 * `harness/perf-index.js`, la sirve y la abre en Chrome/Edge headless con el mapa real. El banco
 * mide dentro del navegador (marcadores recreados, reenvíos del trazado al motor de mapas,
 * fotogramas largos) y devuelve el informe por POST a `/result`, que es lo que recoge este script.
 *
 * Se ejecutan dos modos sobre la misma máquina y el mismo viaje: `fixed` (la tubería real de la
 * app) y `naive` (el comportamiento anterior al arreglo), para poder comparar.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const outDir = join(root, '.perf-proof');
const port = 8098;
const browserProfileDir = join(root, '.perf-proof-profile');
const toPosixPath = (value) => value.replace(/\\/g, '/');

const CHROME_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const chrome = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!chrome) {
  console.error('No se encontró Chrome/Edge para la medición.');
  process.exit(1);
}

// 1) Exportar la web con el entry del banco (se restaura `main` pase lo que pase).
if (!process.argv.includes('--skip-export')) {
  const pkgPath = join(root, 'package.json');
  const pkgOriginal = readFileSync(pkgPath, 'utf8');
  try {
    const pkg = JSON.parse(pkgOriginal);
    pkg.main = 'harness/perf-index.js';
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
    rmSync(outDir, { recursive: true, force: true });
    execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', '.perf-proof'], {
      cwd: root,
      stdio: 'inherit',
      shell: true,
    });
  } finally {
    writeFileSync(pkgPath, pkgOriginal);
  }
}

// 2) Servir el export y recoger el informe.
const MIME = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};
let onReport = null;
const server = createServer((req, res) => {
  if (req.method === 'POST' && req.url.startsWith('/result')) {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      res.writeHead(204).end();
      try {
        onReport?.(JSON.parse(body));
      } catch {
        onReport?.(null);
      }
    });
    return;
  }
  const url = decodeURIComponent(req.url.split('?')[0]);
  let file = join(outDir, url === '/' ? 'index.html' : url);
  if (!existsSync(file) || statSync(file).isDirectory()) {
    file = join(outDir, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((done) => server.listen(port, done));

async function measure(mode) {
  // Un perfil por modo: al cerrar el navegador Windows deja el anterior bloqueado un rato, y
  // borrarlo o reutilizarlo deja la segunda medición esperando el lock para siempre.
  const profileDir = `${browserProfileDir}-${mode}`;
  rmSync(profileDir, { recursive: true, force: true });
  const report = new Promise((done) => {
    onReport = done;
  });
  const child = spawn(
    chrome,
    [
      '--headless=new',
      '--no-sandbox',
      `--user-data-dir=${toPosixPath(profileDir)}`,
      '--no-first-run',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=520,900',
      // MapLibre necesita WebGL; sin GPU se resuelve por software (SwiftShader).
      '--enable-unsafe-swiftshader',
      '--use-gl=swiftshader',
      `http://localhost:${port}/?mode=${mode}`,
    ],
    { stdio: 'ignore' }
  );

  const result = await Promise.race([
    report,
    new Promise((done) => setTimeout(() => done(null), 90000)),
  ]);
  child.kill();
  return result;
}

const results = {};
for (const mode of ['fixed', 'naive']) {
  process.stdout.write(`midiendo ${mode}… `);
  results[mode] = await measure(mode);
  console.log(results[mode] ? 'ok' : 'SIN RESPUESTA');
}
server.close();

const { fixed, naive } = results;
if (!fixed) {
  console.error('\nEl modo `fixed` no devolvió medición.');
  process.exit(1);
}

const row = (label, key, unit = '') =>
  `${label.padEnd(34)} ${String(fixed[key]).padStart(9)}${unit}   ${String(naive?.[key] ?? '—').padStart(9)}${unit}`;

console.log(`\n${''.padEnd(34)} ${'ARREGLADO'.padStart(9)}   ${'ANTERIOR'.padStart(9)}`);
console.log('-'.repeat(66));
console.log(row('Marcadores DOM creados', 'markerCreations'));
console.log(row('Reenvíos del trazado (setData)', 'setDataCalls'));
console.log(row('Publicaciones de la animación', 'publications'));
console.log(row('Arrays de tramo re-enviados', 'segmentArrayChanges'));
console.log(row('Objetos de tramo nuevos', 'segmentObjectChanges'));
console.log(row('Fotograma p50', 'frameP50', ' ms'));
console.log(row('Fotograma p95', 'frameP95', ' ms'));
console.log(row('Fotograma máximo', 'frameMax', ' ms'));
console.log(row('Fotogramas > 50 ms', 'framesOver50ms'));
console.log(row('Fotogramas > 100 ms', 'framesOver100ms'));
console.log(row('Bloqueo del hilo (long tasks)', 'longTasksMs', ' ms'));
console.log(row('Mapas creados / estilo cargado', 'mapsCreated'));
console.log(row('Estilo cargado (veces)', 'styleLoads'));
console.log(
  `${'Momento de los fotogramas largos'.padEnd(34)} ${String((fixed.slowFrameOffsets ?? []).join(',') || '—').padStart(9)}   ${String((naive?.slowFrameOffsets ?? []).join(',') || '—').padStart(9)}`
);
if (fixed.errors?.length) {
  console.log(`\nErrores del mapa (fixed): ${fixed.errors.join(' | ')}`);
}

// 3) Veredicto. Umbrales absolutos: el usuario percibe tirón a partir de fotogramas de ~100 ms.
// 5 marcadores simples + 3 números de tramo + 6 extremos + 120 paradas = 134 en el peor caso, una
// sola vez. Si el trazado los recreara por paso serían miles.
const MARKER_BUDGET = 300;
const checks = [
  ['marcadores recreados dentro del presupuesto', fixed.markerCreations <= MARKER_BUDGET],
  ['ningún fotograma por encima de 100 ms', fixed.framesOver100ms === 0],
  ['solo un tramo se re-envía por publicación', fixed.segmentArrayChanges <= fixed.publications],
];

console.log('');
let ok = true;
checks.forEach(([label, passed]) => {
  ok = ok && passed;
  console.log(`${passed ? 'OK  ' : 'FALLO'} ${label}`);
});
console.log(ok ? '\nVEREDICTO: OK' : '\nVEREDICTO: FALLO');
process.exit(ok ? 0 : 1);
