// =====================================================================
//  Precios Chile desde TCGMatch
//
//  TCGMatch no tiene API pública. Este módulo importa sus precios de
//  referencia (mín / mercado / máx en CLP, por idioma) desde un archivo
//  que te entreguen ellos (acuerdo de datos) en CSV o JSON, local o por URL.
//
//  Formato esperado (una fila por carta e idioma; nombres de columna flexibles):
//    set, number, language, min, market, max, url
//    "ME02: Phantasmal Flames", "125/094", "ES", 200000, 242500, 500000, https://tcgmatch.cl/producto/...
//
//  TCGMatch usa los mismos nombres de set que TCGplayer, así que el cruce
//  se hace por nombre de set + número impreso.
// =====================================================================
import { readFile } from 'node:fs/promises';

// ---------- Normalización para cruzar ----------
export const normSet = s => String(s || '')
  .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');

// "025/131" → "25/131" ; "TG05/TG30" → "tg5/tg30" ; "SV049" → "sv49"
export const normNumber = n => String(n || '').toLowerCase().replace(/\s+/g, '')
  .split('/').map(part => part.replace(/^([a-z]*)0+(\d)/, '$1$2')).join('/');

const LANG = {
  es: 'ES', espanol: 'ES', spanish: 'ES', español: 'ES', sp: 'ES',
  en: 'EN', ingles: 'EN', english: 'EN', inglés: 'EN',
  pt: 'PT', portugues: 'PT', portuguese: 'PT', português: 'PT',
  jp: 'JP', ja: 'JP', japones: 'JP', japanese: 'JP', japonés: 'JP',
};
export const normLang = l => LANG[String(l || '').trim().toLowerCase()] || String(l || '').trim().toUpperCase().slice(0, 2) || 'EN';

const money = v => {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n < 1e9 ? Math.round(n) : null;
};

// Solo links https a tcgmatch.cl
const safeUrl = u => {
  try { const x = new URL(u); return x.protocol === 'https:' && (x.hostname === 'tcgmatch.cl' || x.hostname.endsWith('.tcgmatch.cl')) ? x.href : null; }
  catch { return null; }
};

// ---------- Lectura del archivo ----------
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell); if (row.some(x => x !== '')) rows.push(row);
  const head = rows.shift().map(h => h.trim().toLowerCase());
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const pick = (o, ...keys) => { for (const k of keys) if (o[k] != null && o[k] !== '') return o[k]; return null; };

export async function readFeed(source) {
  const text = /^https?:\/\//.test(source)
    ? await (await fetch(source, { headers: process.env.TCGMATCH_TOKEN ? { Authorization: `Bearer ${process.env.TCGMATCH_TOKEN}` } : {} })).text()
    : await readFile(source, 'utf8');
  const raw = text.trim().startsWith('[') || text.trim().startsWith('{') ? JSON.parse(text) : parseCsv(text);
  const list = Array.isArray(raw) ? raw : raw.results || raw.data || [];
  return list.map(o => {
    const r = Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
    return {
      set: pick(r, 'set', 'set_name', 'edicion', 'edición', 'expansion'),
      number: pick(r, 'number', 'numero', 'número', 'card_number'),
      language: (normLang(pick(r, 'language', 'idioma', 'lang')).match(/^[A-Z]{2}$/) || ['EN'])[0],
      min: money(pick(r, 'min', 'min_clp', 'minimo', 'mínimo')),
      market: money(pick(r, 'market', 'market_clp', 'mercado', 'precio', 'price')),
      max: money(pick(r, 'max', 'max_clp', 'maximo', 'máximo')),
      url: pick(r, 'url', 'link', 'source_url'),
    };
  }).filter(x => x.set && x.number && x.market);
}

// ---------- Cruce con el catálogo ----------
// catalog: [{ product_id, number, set_name }]
export function matchRows(rows, catalog) {
  const idx = new Map();
  for (const p of catalog) idx.set(normSet(p.set_name) + '|' + normNumber(p.number), p.product_id);
  const today = new Date().toISOString().slice(0, 10);
  const matched = [], missed = [];
  const seen = new Set();
  for (const r of rows) {
    const pid = idx.get(normSet(r.set) + '|' + normNumber(r.number));
    if (!pid) { missed.push(r); continue; }
    const key = pid + '|' + r.language;
    if (seen.has(key)) continue;
    seen.add(key);
    matched.push({
      product_id: pid, language: r.language, source: 'tcgmatch',
      min_clp: r.min, market_clp: r.market, max_clp: r.max, source_url: safeUrl(r.url), updated_on: today,
    });
  }
  return { matched, missed };
}

// ---------- Importar a Supabase ----------
export async function importTcgmatch(db, source) {
  const rows = await readFeed(source);
  const catalog = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('products').select('product_id, number, set:sets(name)')
      .eq('kind', 'card').not('number', 'is', null).range(from, from + 999);
    if (error) throw error;
    catalog.push(...data.map(p => ({ product_id: p.product_id, number: p.number, set_name: p.set?.name })));
    if (data.length < 1000) break;
  }
  const { matched, missed } = matchRows(rows, catalog);
  for (let i = 0; i < matched.length; i += 1000) {
    const { error } = await db.from('prices_cl').upsert(matched.slice(i, i + 1000), { onConflict: 'product_id,language,source' });
    if (error) throw error;
  }
  return { total: rows.length, matched: matched.length, missed: missed.slice(0, 20) };
}
