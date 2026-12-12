// Página pública de una vitrina (binder.goodpull.cl/v/<nombre>). HTML armado en el servidor, sin JavaScript.
// Todo lo que viene del usuario se escapa; las fotos se arman desde el número de producto (nunca una URL ajena).

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clp = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const photo = id => (/^\d{1,9}$/.test(String(id)) ? `https://tcgplayer-cdn.tcgplayer.com/product/${id}_200w.jpg` : '');
const GOODPULL_IG = 'goodpull.cl';
const DOWNLOAD = 'https://binder.goodpull.cl';

const card = (c, want, own) => `
  <li class="card">
    <div class="ph">${photo(c.id) ? `<img src="${photo(c.id)}" alt="" loading="lazy" width="200" height="279">` : ''}</div>
    <div class="info">
      <strong>${esc(c.n)}</strong>
      <span class="meta">${esc([c.s, c.num, c.sub].filter(Boolean).join(' · '))}</span>
      ${!want && (c.c || c.l || c.q > 1) ? `<span class="meta">${esc([c.c, c.l, c.q > 1 ? `${c.q} copias` : ''].filter(Boolean).join(' · '))}</span>` : ''}
      <span class="price">${Number(c.p) > 0 ? (want && own ? 'Pago ' : '') + clp(c.p) : 'A convenir'}</span>
    </div>
  </li>`;

const STYLE = `
:root { --bg:#F2ECE1; --ink:#121212; --orange:#FF5A1F; --yellow:#FFD23F; --mute:#5F584E; --surface:#FFFDF8 }
* { box-sizing:border-box } body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.45 Archivo, system-ui, sans-serif }
a { color:inherit } main { max-width:980px; margin:0 auto; padding:20px max(16px, env(safe-area-inset-left)) 40px }
header.top { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap }
.brand { font:400 22px/1 Anton, Impact, sans-serif; letter-spacing:.02em; text-decoration:none }
.brand b { background:var(--yellow); border:2px solid var(--ink); border-radius:6px; padding:2px 6px; margin-left:6px; font-weight:400 }
h1 { font:400 clamp(32px, 7vw, 54px)/1 Anton, Impact, sans-serif; text-transform:uppercase; margin:22px 0 6px }
.sub { color:var(--mute); margin:0 0 14px }
.contact { display:flex; gap:10px; flex-wrap:wrap; margin:0 0 18px }
.btn { display:inline-flex; align-items:center; gap:8px; border:2px solid var(--ink); border-radius:12px; padding:10px 14px; background:var(--surface); box-shadow:3px 3px 0 var(--ink); font-weight:700; text-decoration:none }
.btn.ig { background:var(--orange) } .btn.wa { background:var(--yellow) }
.stats { display:grid; grid-template-columns:repeat(auto-fit, minmax(120px, 1fr)); gap:10px; margin:0 0 22px }
.stats div { background:var(--surface); border:2px solid var(--ink); border-radius:12px; padding:10px 12px }
.stats .k { display:block; font-size:12px; color:var(--mute); text-transform:uppercase; letter-spacing:.06em }
.stats .v { font:400 24px/1.1 Anton, Impact, sans-serif }
h2 { font:400 26px/1 Anton, Impact, sans-serif; text-transform:uppercase; margin:26px 0 4px; display:flex; gap:10px; align-items:baseline }
h2 small { font:600 14px Archivo, sans-serif; color:var(--mute); text-transform:none }
.note { color:var(--mute); margin:0 0 12px; font-size:14px }
ul.grid { list-style:none; padding:0; margin:0; display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:12px }
.card { background:var(--surface); border:2px solid var(--ink); border-radius:12px; overflow:hidden; display:flex; flex-direction:column; box-shadow:3px 3px 0 var(--ink) }
.ph { aspect-ratio:63/88; background:#e4ddd0 } .ph img { width:100%; height:100%; object-fit:cover; display:block }
.info { padding:8px 10px 10px; display:grid; gap:2px } .info strong { font-size:14px; line-height:1.2 }
.meta { font-size:12px; color:var(--mute) } .price { font:400 19px/1.2 Anton, Impact, sans-serif; margin-top:4px }
footer { margin-top:34px; padding-top:18px; border-top:2px dashed var(--ink); display:grid; gap:10px; justify-items:start }
footer p { margin:0; color:var(--mute); font-size:13px }
.empty { padding:40px 0 }
`;

const head = (title, desc, origin, path) => `<!doctype html><html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(origin + path)}"><meta property="og:type" content="website">
<meta property="og:image" content="${esc(origin)}/brand/og-image.png"><meta name="theme-color" content="#F2ECE1">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wght@400;600;700&display=swap">
<style>${STYLE}</style></head><body><main>
<header class="top"><a class="brand" href="${DOWNLOAD}">GOODPULL<b>BINDER</b></a>
<a class="btn" href="https://instagram.com/${GOODPULL_IG}" rel="noopener">@${GOODPULL_IG}</a></header>`;

const foot = () => `
<footer>
  <a class="btn" href="${DOWNLOAD}">Hecho con GoodPull Binder · Descárgala gratis</a>
  <a class="btn ig" href="https://instagram.com/${GOODPULL_IG}" rel="noopener">Síguenos en Instagram @${GOODPULL_IG}</a>
  <p>Precios en pesos chilenos de referencia o del vendedor. GoodPull no participa en la venta: acuerda el envío y el pago directo con el vendedor.</p>
</footer></main></body></html>`;

export function renderShowcase(d, slug, origin) {
  const s = d.snapshot || {};
  const offer = Array.isArray(s.offer) ? s.offer.slice(0, 500) : [];
  const wants = Array.isArray(s.wants) ? s.wants.slice(0, 500) : [];
  const own = !!s.ownWants;
  const name = d.alias || slug;
  const total = offer.reduce((a, c) => a + (Number(c.p) || 0) * (Number(c.q) || 1), 0);
  const copies = offer.reduce((a, c) => a + (Number(c.q) || 1), 0);
  const ig = /^[A-Za-z0-9._]{1,30}$/.test(d.instagram || '') ? d.instagram : null;
  const wa = String(d.whatsapp || '').replace(/[^0-9]/g, '');
  const when = d.updated_at ? new Date(d.updated_at).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' }) : '';
  const desc = `${offer.length} ${offer.length === 1 ? 'carta' : 'cartas'} a la venta o cambio${wants.length ? ` y ${wants.length} que busca` : ''}. Pokémon TCG.`;
  return head(`Vitrina de ${name} · GoodPull Binder`, desc, origin, `/v/${slug}`) + `
<h1>Vitrina de ${esc(name)}</h1>
<p class="sub">Cartas Pokémon TCG a la venta y cambio${when ? ` · actualizada el ${esc(when)}` : ''}</p>
${ig || wa.length >= 8 ? `<div class="contact">
  ${ig ? `<a class="btn ig" href="https://instagram.com/${esc(ig)}" rel="noopener nofollow">Instagram @${esc(ig)}</a>` : ''}
  ${wa.length >= 8 ? `<a class="btn wa" href="https://wa.me/${esc(wa)}" rel="noopener nofollow">WhatsApp</a>` : ''}
</div>` : ''}
<div class="stats">
  <div><span class="k">Cartas</span><span class="v">${offer.length}</span></div>
  <div><span class="k">Copias</span><span class="v">${copies}</span></div>
  <div><span class="k">Total</span><span class="v">${clp(total)}</span></div>
  <div><span class="k">Busca</span><span class="v">${wants.length}</span></div>
</div>
${offer.length ? `<h2>Vendo / cambio <small>${offer.length}</small></h2><ul class="grid">${offer.map(c => card(c, false)).join('')}</ul>` : ''}
${wants.length ? `<h2>Busco <small>${wants.length}</small></h2>
<p class="note">${offer.length ? 'Puedo cambiar las cartas de arriba por estas: el precio de cada una ayuda a cuadrar el cambio.' : 'Cartas que estoy buscando.'}</p>
<ul class="grid">${wants.map(c => card(c, true, own)).join('')}</ul>` : ''}
${!offer.length && !wants.length ? '<p class="empty">Esta vitrina está vacía por ahora.</p>' : ''}
` + foot();
}

export function renderNotFound(origin, msg = 'Esta vitrina no existe o su dueño la dejó privada.') {
  return head('Vitrina no disponible · GoodPull Binder', msg, origin, '/v/') + `
<h1>Vitrina no disponible</h1><p class="sub">${esc(msg)}</p>` + foot();
}
