// PDF de la vitrina (vendo / cambio + busco), armado 100 % en el teléfono: no pasa por ningún servidor.
// Lleva foto de cada carta cuando el sitio de origen lo permite (si no, se dibuja la carta), precios en pesos,
// el contacto opcional del vendedor (Pro) y el pie de GoodPull Binder con un QR para descargar la app.
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { cardName, dexImageUrl, setTitle, variantLabel } from './catalog.js';
import { clp, subLabel } from './format.js';

const C = { cream: '#F2ECE1', ink: '#121212', orange: '#FF5A1F', yellow: '#FFD23F', mute: '#5F584E', line: '#DCD3C4', paper: '#FFFFFF' };
const PW = 595.28, PH = 841.89, M = 28;
const TONES = { com: '#9A9286', unc: '#4F7CC4', rare: '#283B6A', holo: '#8B5CF6', ir: '#0E8F8E', sir: '#D02670', gold: '#C99319', sealed: '#6E675D' };

// Helvetica del PDF solo trae caracteres latinos: se limpian los demás
const latin = s => String(s ?? '').normalize('NFC').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7E -ÿ]/g, '').trim();
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

const loadImg = (src, cors) => new Promise((resolve, reject) => {
  const i = new Image(); if (cors) i.crossOrigin = 'anonymous';
  const t = setTimeout(() => reject(new Error('timeout')), 7000);
  i.onload = () => { clearTimeout(t); resolve(i); }; i.onerror = () => { clearTimeout(t); reject(new Error('img')); }; i.src = src;
});
function tone(p) {
  if (p.kind === 'sealed') return TONES.sealed;
  const r = String(p.rarity || '').toLowerCase();
  if (/special illustration|hyper|secret|gold/.test(r)) return TONES.sir;
  if (/illustration/.test(r)) return TONES.ir;
  if (/ultra|double|holo|ex|vmax|vstar/.test(r)) return TONES.holo;
  if (/rare/.test(r)) return TONES.rare;
  if (/uncommon/.test(r)) return TONES.unc;
  return TONES.com;
}
// Puente de fotos: en la web, el mismo sitio; en la app de celular, binder.goodpull.cl (VITE_IMG_PROXY)
const IMG_PROXY = import.meta.env.VITE_IMG_PROXY || (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? '/img/' : null);
// Foto de la carta como JPEG (o una carta dibujada con sus datos si la foto no se puede usar)
async function cardJpeg(p) {
  const W = 252, H = 352;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  // TCGplayer no deja usar sus fotos en un PDF desde el navegador: se piden por nuestro puente (/img/…, con permiso CORS)
  const id = /^\d+$/.test(String(p.product_id)) ? p.product_id : null;
  const urls = [id && IMG_PROXY ? `${IMG_PROXY}${id}_400w.jpg` : null, dexImageUrl(p, 'low')].filter(Boolean);
  for (const u of urls) {
    try {
      const img = await loadImg(u, true);
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      const r = Math.max(W / img.width, H / img.height);
      g.drawImage(img, (W - img.width * r) / 2, (H - img.height * r) / 2, img.width * r, img.height * r);
      return c.toDataURL('image/jpeg', 0.82); // si la foto no lo permite, esto falla y se usa la dibujada
    } catch { /* siguiente */ }
  }
  const t = tone(p);
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, t); grad.addColorStop(1, '#121212');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.font = '500 22px "DM Mono", monospace'; g.fillText(latin(p.number || (p.kind === 'sealed' ? 'SELLADO' : '')), 18, 38);
  g.font = '400 34px Anton, Impact, sans-serif'; g.textAlign = 'center';
  const words = latin(cardName(p)).toUpperCase().split(' '); let line = '', y = H / 2 - 24;
  for (const w of words) { if (g.measureText(line + ' ' + w).width > W - 36 && line) { g.fillText(line.trim(), W / 2, y); line = w; y += 38; } else line += ' ' + w; }
  g.fillText(line.trim(), W / 2, y);
  g.font = '700 16px Archivo, sans-serif'; g.fillText(latin(p.rarity || ''), W / 2, H - 26);
  return c.toDataURL('image/jpeg', 0.85);
}

// Encabezado de marca (dibujado con las fuentes de la app y pegado como imagen)
async function headerPng({ alias, date, first }) {
  await Promise.all([document.fonts.load('400 80px Anton'), document.fonts.load('800 40px Archivo'), document.fonts.load('500 30px "DM Mono"')]).catch(() => {});
  const S = 3, w = PW - 2 * M, h = first ? 92 : 40;
  const c = document.createElement('canvas'); c.width = w * S; c.height = h * S;
  const g = c.getContext('2d'); g.scale(S, S);
  g.fillStyle = C.cream; g.fillRect(0, 0, w, h);
  try {
    const logo = await loadImg('./brand/logo.webp');
    const lw = first ? 150 : 84, lh = (logo.height / logo.width) * lw;
    g.drawImage(logo, 0, first ? 6 : 4, lw, lh);
    // etiqueta BINDER
    const fs = first ? 12 : 8; g.font = `400 ${fs}px Anton`;
    const tw = g.measureText('BINDER').width + fs;
    g.save(); g.translate(lw - tw - 2, (first ? 6 : 4) + lh - fs * 0.6); g.rotate(-4 * Math.PI / 180);
    g.fillStyle = C.ink; g.fillRect(1.5, 1.5, tw, fs * 1.5); g.fillStyle = C.yellow; g.fillRect(0, 0, tw, fs * 1.5);
    g.strokeStyle = C.ink; g.lineWidth = 1.2; g.strokeRect(0, 0, tw, fs * 1.5);
    g.fillStyle = C.ink; g.textBaseline = 'middle'; g.fillText('BINDER', fs / 2, fs * 0.78);
    g.restore();
  } catch { /* sin logo */ }
  g.textAlign = 'right'; g.textBaseline = 'alphabetic';
  if (first) {
    g.font = '400 40px Anton'; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = C.ink;
    g.strokeText('VITRINA', w, 46); g.fillStyle = C.orange; g.fillText('VITRINA', w, 46);
    g.fillStyle = C.ink; g.font = '800 13px Archivo'; if (alias) g.fillText(latin(alias), w, 66);
    g.fillStyle = C.mute; g.font = '500 9px "DM Mono"'; g.fillText(latin(date).toUpperCase(), w, alias ? 80 : 66);
  } else {
    g.fillStyle = C.mute; g.font = '500 8px "DM Mono"'; g.fillText(latin(`VITRINA${alias ? ' · ' + alias : ''} · ${date}`).toUpperCase(), w, 24);
  }
  return c.toDataURL('image/png');
}

/**
 * offer: [{ product, sub, qty, price, condition, language }] · wants: [{ product, sub, price, own }] (own = precio que paga el vendedor)
 * seller: { alias, instagram, whatsapp } (solo Pro) · pro: true/false · url: link del QR
 */
export async function renderShowcasePdf({ offer, wants, seller, pro, url }) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  pdf.setProperties({ title: 'Vitrina · GoodPull Binder', creator: 'GoodPull Binder', subject: 'Cartas en venta y cambio' });
  const date = new Date().toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
  const alias = pro ? latin(seller?.alias) : '';
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 300, color: { dark: C.ink, light: '#FFFFFF' } });
  const [head1, head2] = await Promise.all([headerPng({ alias, date, first: true }), headerPng({ alias, date, first: false })]);
  const imgs = new Map();
  await Promise.all([...offer, ...wants].map(async l => {
    const k = String(l.product.product_id);
    if (!imgs.has(k)) imgs.set(k, cardJpeg(l.product));
  }));
  for (const [k, v] of imgs) imgs.set(k, await v);

  const FOOT = pro ? 64 : 78;
  let y = 0;
  const fill = h => pdf.setFillColor(...hex(h)), stroke = h => pdf.setDrawColor(...hex(h)), color = h => pdf.setTextColor(...hex(h));
  const newPage = first => {
    if (!first) pdf.addPage();
    fill(C.cream); pdf.rect(0, 0, PW, PH, 'F');
    pdf.addImage(first ? head1 : head2, 'PNG', M, M - 6, PW - 2 * M, first ? 92 : 40);
    y = M - 6 + (first ? 92 : 40) + 10;
  };
  const room = need => { if (y + need > PH - FOOT) newPage(false); };

  newPage(true);
  // Contacto (Pro)
  if (pro && (seller?.instagram || seller?.whatsapp)) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.5); color(C.ink);
    let x = M;
    if (seller.instagram) {
      const t = `Instagram @${latin(seller.instagram)}`;
      pdf.textWithLink(t, x, y + 4, { url: `https://www.instagram.com/${encodeURIComponent(seller.instagram)}/` }); x += pdf.getTextWidth(t) + 18;
    }
    if (seller.whatsapp) {
      const t = `WhatsApp ${latin(seller.whatsapp)}`;
      pdf.textWithLink(t, x, y + 4, { url: `https://wa.me/${String(seller.whatsapp).replace(/\D/g, '')}` });
    }
    y += 18;
  }

  const section = (title, sub) => {
    room(60);
    fill(C.ink); pdf.roundedRect(M, y, PW - 2 * M, 24, 5, 5, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12); color(C.yellow); pdf.text(title, M + 10, y + 16);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); color('#F2ECE1'); pdf.text(sub, PW - M - 10, y + 15.5, { align: 'right' });
    y += 34;
  };
  // Grilla de cartas
  const grid = (lines, cols, big, prefix = '') => {
    const gap = 10, cw = (PW - 2 * M - gap * (cols - 1)) / cols;
    const iw = cw - 14, ih = iw * 88 / 63, chh = ih + (big ? 72 : 52);
    lines.forEach((l, i) => {
      const col = i % cols;
      if (col === 0) { if (i) y += chh + gap; room(chh); }
      const x = M + col * (cw + gap);
      fill(C.paper); stroke(C.ink); pdf.setLineWidth(1.2); pdf.roundedRect(x, y, cw, chh, 7, 7, 'FD');
      const img = imgs.get(String(l.product.product_id));
      if (img) pdf.addImage(img, 'JPEG', x + 7, y + 7, iw, ih, undefined, 'FAST');
      let ty = y + 8 + ih + 11;
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(big ? 7.8 : 6.8); color(C.ink);
      const vl = variantLabel(l.product), cn = cardName(l.product);
      const name = latin(l.product.kind === 'sealed' ? l.product.name : `${cn}${vl && !cn.toLowerCase().includes(vl.toLowerCase()) ? ' · ' + vl : ''}`);
      const nl = pdf.splitTextToSize(name, cw - 14).slice(0, 2);
      pdf.text(nl, x + 7, ty); ty += nl.length * (big ? 9 : 8);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(big ? 6.6 : 6); color(C.mute);
      const meta1 = latin([l.product.custom ? 'Producto propio' : setTitle(l.product.set), l.product.number].filter(Boolean).join(' · '));
      pdf.text(pdf.splitTextToSize(meta1, cw - 14)[0], x + 7, ty); ty += big ? 8 : 7;
      if (big) {
        const meta2 = latin((l.product.kind === 'card' ? [subLabel(l.sub), l.condition, l.language] : [l.language]).filter(Boolean).join(' · '));
        pdf.text(meta2, x + 7, ty);
      }
      // precio
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(big ? 10.5 : 8.5); color(big ? '#C23E0C' : C.ink);
      pdf.text(l.price > 0 ? prefix + latin(clp(l.price)) : 'A convenir', x + 7, y + chh - 8);
      if (big && l.qty > 1) {
        fill(C.ink); pdf.roundedRect(x + cw - 32, y + chh - 19, 25, 13, 3, 3, 'F');
        pdf.setFontSize(7.5); color(C.cream); pdf.text(`x${l.qty}`, x + cw - 19.5, y + chh - 10, { align: 'center' });
      }
    });
    if (lines.length) y += chh + gap + 4;
  };

  if (offer.length) {
    const total = offer.reduce((a, l) => a + l.price * l.qty, 0);
    const units = offer.reduce((a, l) => a + l.qty, 0);
    section('VENDO / CAMBIO', `${units} ${units === 1 ? 'carta' : 'cartas'} · total ${latin(clp(total))}`);
    grid(offer, 5, true);
  }
  if (wants.length) {
    const total = wants.reduce((a, l) => a + (l.price || 0), 0);
    const own = wants.some(l => l.own);
    section('BUSCO', `${wants.length} ${wants.length === 1 ? 'carta' : 'cartas'} · ${own ? 'pago' : 'referencia'} ${latin(clp(total))}`);
    if (offer.length) { // vendo + busco: deja claro que se puede cambiar
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); color(C.mute);
      pdf.text('Puedo cambiar las cartas de VENDO por estas: el precio de cada una ayuda a cuadrar el cambio.', M, y - 2); y += 10;
    }
    grid(wants, 6, false, own ? 'Pago ' : '');
  }

  // Plan gratis: invitación más visible al final
  if (!pro) {
    room(96);
    fill(C.orange); stroke(C.ink); pdf.setLineWidth(2); pdf.roundedRect(M, y, PW - 2 * M, 86, 10, 10, 'FD');
    pdf.addImage(qr, 'PNG', PW - M - 76, y + 8, 70, 70);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(17); color(C.ink); pdf.text('Arma tu vitrina gratis', M + 16, y + 34);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10);
    pdf.text('Registra tu colección, mira cuánto vale y comparte tus cartas', M + 16, y + 52);
    pdf.text('con GoodPull Binder. Escanea el código para descargar la app.', M + 16, y + 66);
    pdf.link(PW - M - 76, y + 8, 70, 70, { url });
    y += 96;
  }

  // Pie en todas las páginas
  const pages = pdf.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    const fy = PH - FOOT + 10;
    stroke(C.ink); pdf.setLineWidth(1.5); pdf.line(M, fy, PW - M, fy);
    const qs = pro ? 40 : 52;
    pdf.addImage(qr, 'PNG', PW - M - qs, fy + 6, qs, qs); pdf.link(PW - M - qs, fy + 6, qs, qs, { url });
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(pro ? 9 : 11); color(C.ink);
    pdf.textWithLink('Hecho con GoodPull Binder · @goodpull.cl', M, fy + 20, { url });
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.6); color(C.mute);
    pdf.text(`Precios en pesos chilenos, de referencia (TCGMatch / TCGplayer)${pro ? ' o puestos por el vendedor' : ''}. ${date}.`, M, fy + 32);
    pdf.text('GoodPull Binder es una app independiente, no afiliada ni respaldada por The Pokémon Company, Nintendo ni Creatures.', M, fy + 41);
    pdf.text(`Página ${p} de ${pages} · Descarga la app: escanea el código`, M, fy + 50);
  }
  return pdf.output('blob');
}
