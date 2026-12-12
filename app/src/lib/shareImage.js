// Imágenes para compartir en Instagram / TikTok, dibujadas en el celular con la marca GoodPull Binder:
// progreso de un set y colección (1080×1350, feed) y "¡Good pull!" (1080×1920, historia).
// La foto de la carta solo se usa si el sitio de origen la permite (si no, se dibuja la carta con sus datos).
import { clp } from './format.js';

const C = { cream: '#F2ECE1', ink: '#121212', orange: '#FF5A1F', yellow: '#FFD23F', mute: '#5F584E', paper: '#FBF8F2' };
const W = 1080, H = 1350;

const loadImg = src => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = src; });

async function setup(h = H) {
  await Promise.all([document.fonts.load('400 80px Anton'), document.fonts.load('800 40px Archivo'), document.fonts.load('500 30px "DM Mono"')]).catch(() => {});
  const c = document.createElement('canvas'); c.width = W; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = C.cream; g.fillRect(0, 0, W, h);
  return { c, g };
}

// Rectángulo estilo sticker: borde de tinta y sombra dura
function sticker(g, x, y, w, h, fill, r = 26, shadow = 8) {
  g.fillStyle = C.ink; round(g, x + shadow, y + shadow, w, h, r); g.fill();
  g.fillStyle = fill; round(g, x, y, w, h, r); g.fill();
  g.lineWidth = 5; g.strokeStyle = C.ink; round(g, x, y, w, h, r); g.stroke();
}
function round(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function fitText(g, text, font, maxW, startSize, minSize = 40) {
  let s = startSize;
  do { g.font = font.replace('{s}', s); s -= 4; } while (g.measureText(text).width > maxW && s > minSize);
  return s + 4;
}

async function header(g, top = 70, w = 560) {
  try {
    const logo = await loadImg('./brand/logo.webp');
    const h = (logo.height / logo.width) * w;
    g.drawImage(logo, (W - w) / 2, top, w, h);
    // etiqueta BINDER
    g.save(); g.translate((W + w) / 2 - 120, top + h + 8); g.rotate(-4 * Math.PI / 180);
    sticker(g, -10, -42, 190, 62, C.yellow, 12, 5);
    g.fillStyle = C.ink; g.font = '400 44px Anton'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('BINDER', 85, -10); g.restore();
  } catch { /* sin logo: igual se genera la imagen */ }
}
function footer(g, h = H) {
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = C.mute; g.font = '500 30px "DM Mono"';
  g.fillText('HECHO CON GOODPULL BINDER · @GOODPULL.CL', W / 2, h - 56);
}
// Sello "¡SET COMPLETO!" (amarillo, girado, con destello)
function stamp(g, x, y, text, angle = -8) {
  g.save(); g.translate(x, y); g.rotate(angle * Math.PI / 180);
  g.font = '400 86px Anton'; const tw = g.measureText(text).width;
  sticker(g, -tw / 2 - 34, -70, tw + 68, 112, C.yellow, 18, 9);
  g.fillStyle = C.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, -12);
  g.restore();
}
function toBlob(c) { return new Promise(r => c.toBlob(r, 'image/png')); }

/** Progreso de una colección: título, % completo, cartas y valor, y una grilla de cartas tengo / me faltan */
export async function renderSetImage({ title, owned, total, valueClp, cells, complete = false }) {
  const { c, g } = await setup();
  await header(g);
  g.textAlign = 'center'; g.fillStyle = C.ink; g.textBaseline = 'alphabetic';
  const t = title.toUpperCase();
  fitText(g, t, '400 {s}px Anton', W - 140, 92);
  g.fillText(t, W / 2, 390);

  const pct = total ? Math.floor((owned / total) * 100) : 0;
  // porcentaje grande en naranja con borde
  g.font = '400 210px Anton'; g.lineWidth = 12; g.strokeStyle = C.ink; g.lineJoin = 'round';
  g.strokeText(pct + '%', W / 2, 610); g.fillStyle = C.orange; g.fillText(pct + '%', W / 2, 610);
  g.fillStyle = C.ink; g.font = '800 42px Archivo';
  g.fillText(`${owned} de ${total} cartas`, W / 2, 680);

  // barra de progreso
  sticker(g, 110, 715, W - 220, 46, C.paper, 23, 6);
  if (pct > 0) { g.fillStyle = C.orange; round(g, 113, 718, Math.max(40, (W - 226) * (owned / total)), 40, 20); g.fill(); }

  // grilla: cada carta del set (tengo = color, falta = vacía)
  const n = Math.min(cells.length, 400);
  const cols = n > 200 ? 25 : n > 100 ? 20 : 15;
  const gap = 6, gw = W - 220, size = (gw - gap * (cols - 1)) / cols;
  const rows = Math.ceil(n / cols);
  const gh = rows * (size * 1.25) + (rows - 1) * gap;
  const top = 800 + Math.max(0, (330 - gh) / 2);
  const left = 110 + (n < cols ? (gw - n * (size + gap) + gap) / 2 : 0); // pocas cartas: centradas
  for (let i = 0; i < n; i++) {
    const x = left + (i % cols) * (size + gap), y = top + Math.floor(i / cols) * (size * 1.25 + gap);
    if (y + size * 1.25 > 1150) break;
    g.fillStyle = cells[i] ? (i % 7 === 0 ? C.yellow : C.orange) : C.paper;
    round(g, x, y, size, size * 1.25, 4); g.fill();
    g.lineWidth = 2; g.strokeStyle = cells[i] ? C.ink : '#C9C0B2'; g.stroke();
  }

  if (valueClp > 0) {
    g.fillStyle = C.ink; g.font = '800 40px Archivo'; g.textAlign = 'center';
    g.fillText(`Valor: ${clp(valueClp)}`, W / 2, 1215);
  }
  if (complete) stamp(g, W / 2, 1100, '¡SET COMPLETO!', -6);
  footer(g);
  return toBlob(c);
}

const loadCors = src => new Promise((resolve, reject) => {
  const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => resolve(i); i.onerror = reject; i.src = src;
});
async function firstImage(urls) {
  for (const u of urls.filter(Boolean)) { try { return await loadCors(u); } catch { /* siguiente */ } }
  return null;
}
function rays(g, cx, cy, h) {
  g.save(); g.translate(cx, cy);
  for (let i = 0; i < 24; i++) {
    g.rotate(Math.PI / 12);
    g.fillStyle = i % 2 ? 'rgba(255, 90, 31, 0.16)' : 'rgba(255, 210, 63, 0.22)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-90, -h); g.lineTo(90, -h); g.closePath(); g.fill();
  }
  g.restore();
}

/**
 * "¡GOOD PULL!": la mejor carta que salió al abrir un producto, en formato historia de Instagram (1080×1920).
 * card: { urls: [foto…], name, number, rarity, foil }, product: { name, urls }, valueClp, setName
 */
export async function renderHitImage({ card, product, valueClp, setName }) {
  const HH = 1920;
  const { c, g } = await setup(HH);
  rays(g, W / 2, 1010, 1400);
  await header(g, 90, 500);

  // Título
  g.save(); g.translate(W / 2, 470); g.transform(1, 0, -0.14, 1, 0, 0);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = '400 168px Anton';
  g.lineWidth = 16; g.lineJoin = 'round'; g.strokeStyle = C.ink; g.strokeText('¡GOOD PULL!', 0, 0);
  g.fillStyle = C.orange; g.fillText('¡GOOD PULL!', 0, 0);
  g.restore();

  // La carta, grande, como sticker
  const cw = 620, ch = Math.round(cw * 88 / 63), cx = (W - cw) / 2, cy = 545;
  const img = await firstImage(card.urls || []);
  g.save(); g.translate(W / 2, cy + ch / 2); g.rotate(-3 * Math.PI / 180); g.translate(-W / 2, -(cy + ch / 2));
  g.fillStyle = C.ink; round(g, cx + 14, cy + 14, cw, ch, 30); g.fill();
  g.save(); round(g, cx, cy, cw, ch, 30); g.clip();
  if (img) g.drawImage(img, cx, cy, cw, ch);
  else {
    const grad = g.createLinearGradient(cx, cy, cx + cw, cy + ch);
    grad.addColorStop(0, '#8B5CF6'); grad.addColorStop(0.5, '#D02670'); grad.addColorStop(1, '#C99319');
    g.fillStyle = grad; g.fillRect(cx, cy, cw, ch);
    g.fillStyle = '#FFFFFF'; g.textAlign = 'left'; g.font = '500 40px "DM Mono"'; g.fillText(card.number || '', cx + 44, cy + 80);
    g.font = '400 92px Anton'; g.textAlign = 'center';
    const words = String(card.name || '').toUpperCase().split(' '); let line = '', y = cy + ch / 2 - 40;
    for (const w of words) { if (g.measureText(line + ' ' + w).width > cw - 90 && line) { g.fillText(line.trim(), W / 2, y); line = w; y += 100; } else line += ' ' + w; }
    g.fillText(line.trim(), W / 2, y);
    g.font = '700 36px Archivo'; g.fillText(card.rarity || '', W / 2, cy + ch - 60);
  }
  if (card.foil) { // brillo holo
    const hg = g.createLinearGradient(cx, cy, cx + cw, cy + ch);
    ['rgba(255,0,132,0.28)', 'rgba(255,255,0,0.22)', 'rgba(0,255,138,0.22)', 'rgba(0,207,255,0.28)', 'rgba(204,76,250,0.28)'].forEach((col, i) => hg.addColorStop(i / 4, col));
    g.globalCompositeOperation = 'overlay'; g.fillStyle = hg; g.fillRect(cx, cy, cw, ch); g.globalCompositeOperation = 'source-over';
    const sh = g.createLinearGradient(cx, cy, cx + cw, cy + ch);
    sh.addColorStop(0.35, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.35)'); sh.addColorStop(0.65, 'rgba(255,255,255,0)');
    g.fillStyle = sh; g.fillRect(cx, cy, cw, ch);
  }
  g.restore();
  g.lineWidth = 8; g.strokeStyle = C.ink; round(g, cx, cy, cw, ch, 30); g.stroke();
  g.restore();

  // Valor (sello amarillo)
  if (valueClp > 0) stamp(g, W / 2, cy + ch + 40, `VALE ${clp(valueClp)}`, -4);

  // Nombre y set
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = C.ink;
  let name = String(card.name || ''); g.font = '800 58px Archivo';
  while (g.measureText(name).width > W - 160 && name.length > 4) name = name.slice(0, -2);
  if (name !== card.name) name = name.trim() + '…';
  g.fillText(name, W / 2, cy + ch + 170);
  g.fillStyle = C.mute; g.font = '500 32px "DM Mono"';
  g.fillText([setName, card.number].filter(Boolean).join(' · ').toUpperCase(), W / 2, cy + ch + 220);

  // De qué producto salió
  if (product?.name) {
    const py = cy + ch + 255, bw = W - 200;
    sticker(g, 100, py, bw, 130, C.paper, 24, 7);
    const pimg = await firstImage(product.urls || []);
    if (pimg) { const s = 104, r = Math.min(s / pimg.width, s / pimg.height); g.drawImage(pimg, 128, py + 13 + (s - pimg.height * r) / 2, pimg.width * r, pimg.height * r); }
    g.textAlign = 'left'; g.fillStyle = C.mute; g.font = '500 26px "DM Mono"'; g.fillText('SALIÓ DE', pimg ? 256 : 136, py + 50);
    g.fillStyle = C.ink; g.font = '800 36px Archivo';
    let pn = product.name; const maxW = bw - (pimg ? 190 : 70);
    while (g.measureText(pn).width > maxW && pn.length > 4) pn = pn.slice(0, -2);
    if (pn !== product.name) pn = pn.trim() + '…';
    g.fillText(pn, pimg ? 256 : 136, py + 96);
  }
  footer(g, HH);
  return toBlob(c);
}

/** Resumen de toda la colección: valor, cartas y las colecciones más avanzadas */
export async function renderCollectionImage({ valueClp, cards, sealed, sets }) {
  const { c, g } = await setup();
  await header(g);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = C.mute; g.font = '500 32px "DM Mono"'; g.fillText('MI COLECCIÓN VALE', W / 2, 380);
  const v = clp(valueClp);
  fitText(g, v, '400 {s}px Anton', W - 160, 170, 80);
  g.lineWidth = 10; g.strokeStyle = C.ink; g.lineJoin = 'round'; g.strokeText(v, W / 2, 545); g.fillStyle = C.orange; g.fillText(v, W / 2, 545);
  g.fillStyle = C.ink; g.font = '800 40px Archivo';
  g.fillText(`${cards.toLocaleString('es-CL')} cartas${sealed ? ` · ${sealed} sellados` : ''}`, W / 2, 615);

  const list = sets.slice(0, 4);
  list.forEach((s, i) => {
    const y = 680 + i * 120;
    sticker(g, 110, y, W - 220, 96, C.paper, 20, 6);
    g.textAlign = 'left'; g.fillStyle = C.ink; g.font = '800 34px Archivo';
    let name = s.title; while (g.measureText(name).width > W - 470 && name.length > 4) name = name.slice(0, -2);
    if (name !== s.title) name = name.trim() + '…';
    g.fillText(name, 140, y + 44);
    g.textAlign = 'right'; g.font = '500 30px "DM Mono"'; g.fillText(`${s.owned}/${s.total}`, W - 140, y + 44);
    g.fillStyle = '#E9E1D2'; round(g, 140, y + 60, W - 280, 16, 8); g.fill();
    g.fillStyle = C.orange; round(g, 140, y + 60, Math.max(16, (W - 280) * Math.min(1, s.owned / (s.total || 1))), 16, 8); g.fill();
  });
  footer(g);
  return toBlob(c);
}

// Vitrina para historia de Instagram (1080×1920): hasta 12 cartas con foto y precio, y el link o la app al pie.
// cards: [{ id, n (nombre), p (precio), q (copias) }] · mode: 'offer' (vendo) | 'wants' (busco)
export async function showcaseStory({ cards, mode = 'offer', alias = '', link = '', ownWants = false, photoUrl }) {
  const HS = 1920;
  const { c, g } = await setup(HS);
  await header(g, 56, 440);
  // título
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = C.ink;
  const title = mode === 'wants' ? 'BUSCO' : 'VENDO / CAMBIO';
  fitText(g, title, '400 {s}px Anton', 900, 120, 70);
  g.fillText(title, W / 2, 400);
  if (alias) { g.font = '800 40px Archivo'; g.fillStyle = C.mute; g.fillText(alias, W / 2, 452); }

  // grilla 3×4
  // el tamaño se ajusta a la cantidad para que nunca choque con el link de abajo
  const list = cards.slice(0, 12), n = list.length;
  const cols = n <= 4 ? 2 : n <= 9 ? 3 : 4, rows = Math.ceil(n / cols), gap = 28, top = 500;
  const label = cols === 4 ? 78 : 112, avail = (HS - 250 - 90) - top;
  let cw = (W - 80 - gap * (cols - 1)) / cols, ch = cw * 88 / 63;
  if (rows * (ch + label) > avail) { ch = avail / rows - label; cw = ch * 63 / 88; }
  const rowH = ch + label, left = (W - (cols * cw + (cols - 1) * gap)) / 2;
  const imgs = await Promise.all(list.map(x => (photoUrl(x.id) ? loadCors(photoUrl(x.id)).catch(() => null) : null)));
  list.forEach((x, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const X = left + col * (cw + gap), Y = top + row * rowH;
    sticker(g, X, Y, cw, ch, C.paper, 16, 6);
    if (imgs[i]) {
      g.save(); round(g, X + 3, Y + 3, cw - 6, ch - 6, 13); g.clip(); g.drawImage(imgs[i], X + 3, Y + 3, cw - 6, ch - 6); g.restore();
    } else {
      g.fillStyle = C.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      fitText(g, x.n, '400 {s}px Anton', cw - 30, 40, 22); g.fillText(x.n, X + cw / 2, Y + ch / 2);
    }
    if (x.q > 1) { sticker(g, X + cw - 74, Y - 14, 70, 48, C.yellow, 12, 4); g.fillStyle = C.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '400 30px Anton'; g.fillText(`×${x.q}`, X + cw - 39, Y + 10); }
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = C.ink;
    const name = x.n.length > 26 ? x.n.slice(0, 25) + '…' : x.n;
    const big = cols < 4;
    fitText(g, name, '800 {s}px Archivo', cw, big ? 28 : 22, 16); g.fillText(name, X + cw / 2, Y + ch + (big ? 40 : 32));
    const price = x.p > 0 ? (mode === 'wants' && ownWants ? 'PAGO ' : '') + clp(x.p) : 'A CONVENIR';
    fitText(g, price, '400 {s}px Anton', cw, big ? 44 : 34, 22); g.fillStyle = mode === 'wants' ? C.ink : C.orange; g.fillText(price, X + cw / 2, Y + ch + (big ? 90 : 70));
  });
  const extra = cards.length - list.length;
  // pie: link o descarga
  const fy = HS - 250;
  if (extra > 0) { g.textAlign = 'center'; g.fillStyle = C.ink; g.font = '800 36px Archivo'; g.fillText(`+${extra} ${extra === 1 ? 'carta más' : 'cartas más'} ${link ? 'en el link' : 'en mi vitrina'}`, W / 2, fy - 30); }
  sticker(g, 60, fy, W - 120, 120, mode === 'wants' ? C.yellow : C.orange, 22, 8);
  g.fillStyle = C.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  const lt = link ? link.replace(/^https?:\/\//, '') : 'Descarga GoodPull Binder gratis';
  fitText(g, lt, '400 {s}px Anton', W - 180, 58, 30); g.fillText(lt, W / 2, fy + 60);
  footer(g, HS);
  return toBlob(c);
}
