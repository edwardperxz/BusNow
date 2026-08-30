/**
 * Prueba visual del reparto de overlays del mapa: exporta la web con el entry `harness/index.js`,
 * la sirve y saca capturas con Chrome headless en varios tamaños y estados del buscador. El propio
 * banco mide en el DOM los rectángulos pintados y escribe el veredicto en la captura y en el título
 * de la página, que es lo que este script recoge.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const outDir = join(root, '.layout-proof');
const shotsDir = join(root, '.layout-proof-shots');
const port = 8099;
const browserProfileDir = join(root, '.layout-proof-profile');
/** Chrome/Edge en Windows solo aceptan estas rutas con barras normales. */
const toPosixPath = (value) => value.replace(/\\/g, '/');

// Edge va primero en Windows: el Chrome instalado aquí se cuelga en modo headless sin sacar la
// captura, mientras que Edge (mismo motor, mismos flags) responde.
const CHROME_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const chrome = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!chrome) {
  console.error('No se encontró Chrome/Edge para las capturas.');
  process.exit(1);
}

// El navegador headless no entrega el viewport que se le pide, así que la «pantalla» la dibuja el
// propio banco (parámetro `h`) y aquí solo se pide una ventana con sitio de sobra para que quepa.
// `top`/`bottom` = safe area de iOS (notch + barra de gestos). Sin ellos el banco daba OK a un
// reparto que en un iPhone pintaba la tarjeta inferior encima de los avisos: los overlays no viven
// en la ventana, sino dentro del `SafeAreaView` de `ScreenShell`.
const IOS_INSETS = 'top=59&bottom=34';
const SCENARIOS = [
  { name: 'ios-neutral-noBuses', height: 852, query: `sheet=neutral&eta=noBuses&${IOS_INSETS}` },
  { name: 'ios-hidden-noBuses', height: 852, query: `sheet=hidden&eta=noBuses&${IOS_INSETS}` },
  { name: 'ios-neutral-live', height: 852, query: `sheet=neutral&eta=live&${IOS_INSETS}` },
  { name: 'ios-small-neutral-noBuses', height: 667, query: `sheet=neutral&eta=noBuses&${IOS_INSETS}` },
  { name: 'phone-neutral-noBuses', height: 852, query: 'sheet=neutral&eta=noBuses' },
  { name: 'phone-hidden-noBuses', height: 852, query: 'sheet=hidden&eta=noBuses' },
  { name: 'phone-neutral-live', height: 852, query: 'sheet=neutral&eta=live' },
  { name: 'phone-neutral-none', height: 852, query: 'sheet=neutral&eta=none' },
  { name: 'phone-expanded-noBuses', height: 852, query: 'sheet=expanded&eta=noBuses' },
  { name: 'small-neutral-noBuses', height: 667, query: 'sheet=neutral&eta=noBuses' },
  { name: 'landscape-neutral-live', height: 393, query: 'sheet=neutral&eta=live' },
  // Pantalla corta: el caso donde el itinerario colapsado y la tarjeta de ETA se peleaban el hueco
  // cuando eran dos tarjetas distintas.
  { name: 'short-neutral-live', height: 448, query: 'sheet=neutral&eta=live' },
];

// 1) Exportar la web con el entry del banco de pruebas (se restaura `main` pase lo que pase).
const pkgPath = join(root, 'package.json');
const pkgOriginal = readFileSync(pkgPath, 'utf8');
try {
  const pkg = JSON.parse(pkgOriginal);
  pkg.main = 'harness/index.js';
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  rmSync(outDir, { recursive: true, force: true });
  execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', '.layout-proof'], {
    cwd: root,
    stdio: 'inherit',
    shell: true,
  });
} finally {
  writeFileSync(pkgPath, pkgOriginal);
}

// 2) Servir el export.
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
const server = createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  let file = join(outDir, url === '/' ? 'index.html' : url);
  if (!existsSync(file) || statSync(file).isDirectory()) {
    file = join(outDir, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((done) => server.listen(port, done));

// 3) Capturas.
mkdirSync(shotsDir, { recursive: true });
const failures = [];
// Un perfil a medio cerrar de una ejecución anterior deja el navegador esperando el lock para
// siempre: se empieza siempre en limpio.
rmSync(browserProfileDir, { recursive: true, force: true });
for (const scenario of SCENARIOS) {
  const target = toPosixPath(join(shotsDir, `${scenario.name}.png`));
  // `spawn` + await, nunca `execFileSync`: el servidor de arriba vive en ESTE proceso, y una
  // llamada síncrona bloquea el bucle de eventos, así que el navegador espera eternamente una
  // respuesta HTTP que nadie atiende.
  await new Promise((done, fail) => {
    const child = spawn(chrome, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      // Sin un perfil propio el proceso se engancha al navegador que el usuario ya tiene abierto y
      // se queda colgado sin sacar la captura.
      `--user-data-dir=${toPosixPath(browserProfileDir)}`,
      '--no-first-run',
      '--hide-scrollbars',
      // Sin esto el navegador escala el viewport y `Dimensions.get('window')` no coincide con la
      // captura, lo que falsea las medidas.
      '--force-device-scale-factor=1',
      // Ventana siempre igual y holgada: con ventanas bajas el navegador entrega capturas en
      // negro. La pantalla que importa es la que dibuja el banco (`h`), no la del navegador.
      '--window-size=520,1032',
      '--virtual-time-budget=8000',
      `--screenshot=${target}`,
      `http://localhost:${port}/?${scenario.query}&h=${scenario.height}`,
    ], { stdio: 'ignore', timeout: 120000 });
    child.on('error', fail);
    child.on('exit', done);
  });
  // Segunda pasada con `--dump-dom` para leer el veredicto como texto: si no, la única forma de
  // saber si un escenario pasa es abrir el PNG y mirar el banner.
  const dom = await new Promise((done, fail) => {
    let out = '';
    const child = spawn(chrome, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--user-data-dir=${toPosixPath(browserProfileDir)}`,
      '--no-first-run',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=520,1032',
      '--virtual-time-budget=8000',
      '--dump-dom',
      `http://localhost:${port}/?${scenario.query}&h=${scenario.height}`,
    ], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 120000 });
    child.stdout.on('data', (chunk) => {
      out += chunk;
    });
    child.on('error', fail);
    child.on('exit', () => done(out));
  });
  const verdict = /(OK sin solapes|FALLO)([^<]*)/.exec(dom.replace(/<[^>]*>/g, '<>'));
  const summary = verdict ? `${verdict[1]}${verdict[2]}`.trim() : 'sin veredicto';
  if (!verdict || verdict[1] !== 'OK sin solapes') {
    failures.push(`${scenario.name}: ${summary}`);
  }
  console.log(`captura: ${scenario.name}.png · ${summary}`);
}
server.close();
console.log(`\nCapturas en ${shotsDir}. El banner superior de cada una dice OK o FALLO.`);
