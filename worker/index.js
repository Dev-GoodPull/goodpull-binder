// Worker de Cloudflare: sirve la app (archivos estáticos) y un puente para las fotos de las cartas.
// /img/<id>_<tamaño>.jpg trae la foto de TCGplayer con permiso CORS, para que el PDF de la vitrina
// pueda usarla (TCGplayer no lo permite directo). Solo acepta números de producto y tamaños conocidos.
const SIZES = new Set(['200w', '400w', 'in_1000x1000']);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/img\/(\d{1,9})_(200w|400w|in_1000x1000)\.jpg$/);
    if (m && SIZES.has(m[2]) && request.method === 'GET') {
      const cors = { 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' };
      const res = await fetch(`https://tcgplayer-cdn.tcgplayer.com/product/${m[1]}_${m[2]}.jpg`, {
        cf: { cacheTtl: 7 * 86400, cacheEverything: true },
      });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.startsWith('image/')) return new Response('Foto no disponible', { status: 404, headers: cors });
      return new Response(res.body, {
        headers: { ...cors, 'content-type': type, 'cache-control': 'public, max-age=604800, immutable' },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
