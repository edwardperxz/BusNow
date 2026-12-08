// Deja `dist-demo` lista para un hosting estático (Cloudflare Pages y similares).
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, '..', 'dist-demo');

// Pages no sube carpetas "node_modules" y Expo deja ahí fuentes e iconos.
const vendor = path.join(out, 'assets', 'node_modules');
if (fs.existsSync(vendor)) {
  fs.renameSync(vendor, path.join(out, 'assets', 'vendor'));
  const jsDir = path.join(out, '_expo', 'static', 'js', 'web');
  let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  for (const file of fs.readdirSync(jsDir).filter((name) => name.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(jsDir, file), 'utf8').split('assets/node_modules/').join('assets/vendor/');
    // Se renombra para no servir una copia en caché con las rutas antiguas.
    const renamed = file.replace(/\.js$/, '-pages.js');
    fs.writeFileSync(path.join(jsDir, renamed), code);
    fs.rmSync(path.join(jsDir, file));
    html = html.split(file).join(renamed);
  }
  fs.writeFileSync(path.join(out, 'index.html'), html);
}

// Servidor de las opiniones (necesita la base D1 enlazada como DB).
fs.copyFileSync(path.join(__dirname, '..', 'demo-server', '_worker.js'), path.join(out, '_worker.js'));

// Sin X-Frame-Options a propósito: el portfolio puede incrustar la demo en un <iframe>.
fs.writeFileSync(
  path.join(out, '_headers'),
  '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n'
);
console.log('Demo lista en dist-demo/');
