// Respaldo de precios: pokemontcg.io (también publica precios de TCGplayer).
// Se usa SOLO si TCGCSV falla para un set en inglés. Actualiza la versión principal de cada carta
// (Normal / Holo / Reverse / 1st Edition); las versiones que TCGplayer vende aparte (Poké Ball,
// Master Ball…) mantienen su último precio hasta que TCGCSV vuelva.
// Clave opcional: POKEMONTCG_API_KEY (gratis en pokemontcg.io; sin clave funciona con menos consultas).
import { variantLabel } from '../../app/src/lib/catalog.js';

const API = 'https://api.pokemontcg.io/v2';
const SUBTYPES = {
  normal: 'Normal', holofoil: 'Holofoil', reverseHolofoil: 'Reverse Holofoil',
  '1stEditionHolofoil': '1st Edition Holofoil', unlimitedHolofoil: 'Unlimited Holofoil',
  '1stEditionNormal': '1st Edition', '1stEdition': '1st Edition',
};

const norm = s => String(s || '').toLowerCase()
  .replace(/^(me|mee|sv|sve|swsh)\d*:\s*/, '').replace(/^(sm|xy)\s*-\s*/, '').replace(/^ex\s+/, '')
  .replace(/pokémon|pokemon/g, '').replace(/\band\b/g, '&').replace(/scarlet & violet 151/, '151')
  .replace(/base set$/, 'base').replace(/[^a-z0-9&]+/g, ' ').trim();
const numKey = n => String(n || '').split('/')[0].toLowerCase().replace(/\s+/g, '').replace(/^([a-z]*)0+(\d)/, '$1$2');

async function get(path) {
  const headers = process.env.POKEMONTCG_API_KEY ? { 'X-Api-Key': process.env.POKEMONTCG_API_KEY } : {};
  const res = await fetch(API + path, { headers });
  if (!res.ok) throw new Error(`pokemontcg.io ${res.status}`);
  return res.json();
}

let setsCache = null;
async function allSets() {
  if (!setsCache) {
    const out = [];
    for (let page = 1; page < 10; page++) {
      const j = await get(`/sets?pageSize=250&page=${page}&select=id,name`);
      out.push(...(j.data || []));
      if (!j.data || j.data.length < 250) break;
    }
    setsCache = out;
  }
  return setsCache;
}

/**
 * Precios de respaldo para un set (grupo de TCGplayer).
 * @param {{name:string}} group  set de nuestro catálogo
 * @param {Array<{product_id:number, name:string, number:string|null, kind:string}>} products  sus productos
 * @returns {Promise<Array<{product_id:number, sub_type:string, market_usd:number, updated_on:string}>>}
 */
export async function fallbackPrices(group, products) {
  const target = norm(group.name);
  const set = (await allSets()).find(s => norm(s.name) === target);
  if (!set) return [];
  // Versión principal de cada número (sin "Poké Ball", "Master Ball"…)
  const base = new Map();
  for (const p of products) {
    if (p.kind !== 'card' || !p.number || variantLabel(p)) continue;
    const k = numKey(p.number);
    if (!base.has(k)) base.set(k, p);
  }
  const today = new Date().toISOString().slice(0, 10);
  const rows = [];
  for (let page = 1; page < 20; page++) {
    const j = await get(`/cards?q=set.id:${encodeURIComponent(set.id)}&select=number,tcgplayer&pageSize=250&page=${page}`);
    for (const c of j.data || []) {
      const p = base.get(numKey(c.number));
      const prices = c.tcgplayer?.prices || {};
      if (!p) continue;
      for (const [k, v] of Object.entries(prices)) {
        const m = v?.market;
        if (!SUBTYPES[k] || typeof m !== 'number' || !(m >= 0 && m < 1e7)) continue;
        rows.push({ product_id: p.product_id, sub_type: SUBTYPES[k], market_usd: Math.round(m * 100) / 100, updated_on: today });
      }
    }
    if (!j.data || j.data.length < 250) break;
  }
  return rows;
}
