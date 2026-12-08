// Cloudflare Pages (modo avanzado): guarda las opiniones de la demo en D1 y sirve la web.
// No se almacena IP, nombre ni ningún otro dato de quien responde.
const ANSWERS = ['yes', 'maybe', 'no'];
const ROLES = ['rider', 'transport', 'other'];

const reply = (status) => new Response(null, { status });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/feedback') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return reply(405);
    if (!env.DB) return reply(503);
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return reply(403);

    const text = await request.text();
    if (text.length > 4000) return reply(413);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return reply(400);
    }
    if (!body || !ANSWERS.includes(body.answer)) return reply(400);

    await env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP, answer TEXT NOT NULL, role TEXT, comment TEXT, language TEXT)'
    ).run();
    await env.DB.prepare('INSERT INTO feedback (answer, role, comment, language) VALUES (?, ?, ?, ?)')
      .bind(
        body.answer,
        ROLES.includes(body.role) ? body.role : null,
        typeof body.comment === 'string' ? body.comment.slice(0, 500) : '',
        body.language === 'en' ? 'en' : 'es'
      )
      .run();
    return reply(204);
  },
};
