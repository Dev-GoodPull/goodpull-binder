// Importar una colección desde CSV (exportaciones de Collectr, TCGplayer, Excel u otras apps).
// Reconoce las columnas por su nombre (en inglés o español) y busca cada carta en el catálogo:
// 1) por número de producto de TCGplayer, 2) por set + número impreso, 3) por nombre.
import { baseName, setTitleEn } from './catalog.js';

const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9&]+/g, ' ').trim();

// Lee CSV con comillas; detecta el separador (coma, punto y coma o tab)
export function parseCsv(text) {
  const clean = String(text || '').replace(/^﻿/, '');
  const first = clean.split(/\r?\n/).find(l => l.trim()) || '';
  const delim = [';', '\t', ','].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (q) {
      if (ch === '"') { if (clean[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(c => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell); if (row.some(c => c.trim())) rows.push(row);
  return rows;
}

const FIELDS = {
  pid: ['tcgplayer id', 'tcgplayer product id', 'product id', 'productid', 'id producto', 'tcgplayer'],
  qty: ['quantity', 'qty', 'count', 'cantidad', 'cant', 'add to quantity', 'total quantity'],
  name: ['product name', 'card name', 'name', 'simple name', 'nombre', 'carta', 'card'],
  set: ['set name', 'set', 'expansion', 'edicion', 'coleccion', 'serie'],
  number: ['card number', 'number', 'numero', 'no', 'collector number', 'n'],
  printing: ['printing', 'variance', 'variant', 'finish', 'foil', 'version', 'variante', 'impresion'],
  condition: ['card condition', 'condition', 'estado', 'cond'],
  language: ['language', 'idioma', 'lang'],
  // Solo precios en pesos (las exportaciones de TCGplayer y Collectr vienen en dólares y se ignoran)
  price: ['pagado unitario clp', 'precio pagado clp', 'precio pagado', 'costo clp', 'pagado clp', 'price paid clp'],
};
export function mapColumns(header) {
  const h = header.map(norm);
  const out = {};
  for (const [f, names] of Object.entries(FIELDS)) {
    const i = names.map(n => h.indexOf(n)).find(x => x >= 0);
    if (i !== undefined) out[f] = i;
  }
  // "Number" puede ser el número de producto en algunos formatos: si hay "Card Number", gana
  return out;
}

const COND = { 'near mint': 'NM', nm: 'NM', mint: 'NM', 'lightly played': 'LP', lp: 'LP', 'moderately played': 'MP', mp: 'MP',
  'heavily played': 'HP', hp: 'HP', damaged: 'DMG', dmg: 'DMG', 'casi nuevo': 'NM', nuevo: 'NM', 'poco jugado': 'LP', jugado: 'MP', danado: 'DMG' };
const LANG = { english: 'EN', ingles: 'EN', en: 'EN', spanish: 'ES', espanol: 'ES', es: 'ES', japanese: 'JP', japones: 'JP', jp: 'JP', ja: 'JP',
  portuguese: 'PT', portugues: 'PT', pt: 'PT', french: 'FR', fr: 'FR', german: 'DE', de: 'DE', italian: 'IT', it: 'IT' };

// Elige la impresión (Normal / Holofoil / Reverse…) que existe para ese producto
function pickSub(product, printing) {
  const subs = (product.prices || []).map(x => x.sub_type);
  const p = norm(printing);
  const want = /reverse/.test(p) ? 'Reverse Holofoil' : /1st|first|primera/.test(p) ? '1st Edition' : /holo|foil/.test(p) ? 'Holofoil' : /normal|non/.test(p) ? 'Normal' : null;
  return (want && subs.find(s => s.startsWith(want))) || (want === 'Holofoil' && subs.find(s => /holo/i.test(s) && !/reverse/i.test(s))) || subs[0] || 'Normal';
}

/**
 * @returns {Promise<{ matched: object[], unmatched: string[], total: number }>}
 *   matched: filas listas para guardar en la colección
 */
export async function matchCsv(text, { sets, backend, onProgress }) {
  // El respaldo de esta misma app ("Descargar mis datos") trae secciones: se usa la de # COLECCION
  const t = String(text || '').replace(/^\uFEFF/, '');
  if (/^#\s*COLECCION/m.test(t)) text = t.split(/^#\s*COLECCION\s*$/m)[1].split(/^#\s*[A-Z]+\s*$/m)[0];
  const rows = parseCsv(text);
  if (rows.length < 2) return { matched: [], unmatched: [], total: 0 };
  const cols = mapColumns(rows[0]);
  if (cols.name === undefined && cols.pid === undefined && cols.number === undefined) throw new Error('No reconocemos las columnas del archivo. Debe tener al menos el nombre o el número de la carta.');
  const setIndex = sets.map(s => ({ s, keys: [norm(s.name), norm(setTitleEn(s)), norm(s.name_es), norm(s.abbreviation)].filter(Boolean) }));
  const findSet = name => {
    const n = norm(name); if (!n) return null;
    return (setIndex.find(x => x.keys.includes(n)) || setIndex.find(x => x.keys.some(k => k.length > 3 && (k.includes(n) || n.includes(k)))))?.s || null;
  };
  const get = (r, f) => (cols[f] !== undefined ? String(r[cols[f]] ?? '').trim() : '');
  const matched = [], unmatched = [];
  const body = rows.slice(1);
  for (let i = 0; i < body.length; i++) {
    const r = body[i];
    if (onProgress && i % 25 === 0) onProgress(i, body.length);
    let product = null;
    const pid = get(r, 'pid').replace(/\D/g, '');
    if (pid) product = await backend.findProduct(Number(pid)).catch(() => null);
    const name = get(r, 'name');
    if (!product) {
      const num = get(r, 'number');
      const m = /([a-z]*)(\d+)\s*(?:\/\s*[a-z]*(\d+))?/i.exec(num);
      const set = findSet(get(r, 'set'));
      if (m) {
        const cands = await backend.findByNumber(parseInt(m[2], 10), m[3] ? parseInt(m[3], 10) : null, set?.group_id || null).catch(() => []);
        const nn = norm(name);
        product = cands.find(p => nn && norm(baseName(p)) === nn) || cands.find(p => nn && norm(p.name).includes(nn))
          || (set ? cands[0] : cands.length === 1 ? cands[0] : null);
      }
      if (!product && name) {
        const found = await backend.searchProducts(name).catch(() => []);
        const nn = norm(name);
        product = found.find(p => p.kind === 'card' && (!set || p.group_id === set.group_id) && norm(baseName(p)) === nn) || null;
      }
    }
    if (!product) { unmatched.push([name, get(r, 'set'), get(r, 'number')].filter(Boolean).join(' · ') || r.join(' ')); continue; }
    const qty = Math.max(1, Math.min(100000, parseInt(get(r, 'qty').replace(/\D/g, ''), 10) || 1));
    const price = Math.round(Number(get(r, 'price').replace(/[^0-9.,]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) || 0);
    matched.push({
      product_id: product.product_id, group_id: product.group_id, product,
      sub_type: pickSub(product, get(r, 'printing')),
      quantity: qty,
      condition: COND[norm(get(r, 'condition'))] || 'NM',
      language: LANG[norm(get(r, 'language'))] || null,
      price_paid_clp: price > 0 && price < 1e9 ? price : null,
    });
  }
  onProgress?.(body.length, body.length);
  return { matched, unmatched, total: body.length };
}
