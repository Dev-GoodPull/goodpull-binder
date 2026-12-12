// Worker de Cloudflare: sirve la app (archivos estáticos) y además:
// · /img/<id>_<tamaño>.jpg → la foto de TCGplayer con permiso CORS, para que el PDF y la imagen para
//   Instagram puedan usarla (TCGplayer no lo permite directo). Solo números de producto y tamaños conocidos.
// · /v/<nombre> → la vitrina pública de un usuario (solo si la publicó), armada aquí y guardada 5 minutos.
import { renderShowcase, renderNotFound } from './showcase-page.js';

const SIZES = new Set(['200w', '400w', 'in_1000x1000']);
const SLUG = /^\/v\/([a-z0-9][a-z0-9_-]{2,29})\/?$/i;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'GET' || request.method === 'HEAD') {
      const img = url.pathname.match(/^\/img\/(\d{1,9})_(200w|400w|in_1000x1000)\.jpg$/);
      if (img && SIZES.has(img[2])) return photo(img[1], img[2]);
      const v = url.pathname.match(SLUG);
      if (v) return showcase(v[1].toLowerCase(), url, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
};

async function photo(id, size) {
  const cors = { 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' };
  const res = await fetch(`https://tcgplayer-cdn.tcgplayer.com/product/${id}_${size}.jpg`, {
    cf: { cacheTtl: 7 * 86400, cacheEverything: true },
  });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/')) return new Response('Foto no disponible', { status: 404, headers: cors });
  return new Response(res.body, { headers: { ...cors, 'content-type': type, 'cache-control': 'public, max-age=604800, immutable' } });
}

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': [
    "default-src 'none'",
    "img-src 'self' https://tcgplayer-cdn.tcgplayer.com data:",
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; '),
};

async function showcase(slug, url, env, ctx) {
  const cache = caches.default;
  const key = new Request(`${url.origin}/v/${slug}`);
  const hit = await cache.match(key);
  if (hit) return hit;

  let data = null;
  try {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/public_showcase`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_KEY, authorization: `Bearer ${env.SUPABASE_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ slug }),
    });
    if (r.ok) data = (await r.json())[0] || null;
    else if (r.status >= 500) throw new Error('db');
  } catch {
    return new Response(renderNotFound(url.origin, 'La vitrina no se pudo cargar. Prueba de nuevo en un rato.'), { status: 503, headers: PAGE_HEADERS });
  }
  const res = data?.snapshot
    ? new Response(renderShowcase(data, slug, url.origin), { headers: { ...PAGE_HEADERS, 'cache-control': 'public, max-age=300' } })
    : new Response(renderNotFound(url.origin), { status: 404, headers: { ...PAGE_HEADERS, 'cache-control': 'public, max-age=60' } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
