// Utilidades de formato y cálculo de valores

export const clp = n =>
  n == null || Number.isNaN(n) ? '—' : '$' + Math.round(n).toLocaleString('es-CL');

export const usd = n =>
  n == null || Number.isNaN(n) ? '—' : 'US$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const pct = n => (n == null || !Number.isFinite(n) ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%');

export const fmtDate = d => {
  if (!d) return '';
  const [y, m, dd] = String(d).slice(0, 10).split('-');
  return `${dd}-${m}-${y}`;
};

// Orden de preferencia de la variante "principal" de un producto
const SUB_ORDER = ['Normal', 'Holofoil', '1st Edition Holofoil', 'Unlimited Holofoil', 'Unlimited', '1st Edition', 'Reverse Holofoil'];
const subRank = s => { const i = SUB_ORDER.indexOf(s); return i === -1 ? 5 : i; };

export function sortedPrices(product) {
  return [...(product?.prices || [])].sort((a, b) => subRank(a.sub_type) - subRank(b.sub_type));
}

export function mainPrice(product) {
  return sortedPrices(product).find(p => p.market_usd != null) || null;
}

export function priceUsd(product, subType) {
  const p = (product?.prices || []).find(x => x.sub_type === subType && x.market_usd != null);
  return p ? Number(p.market_usd) : (mainPrice(product)?.market_usd != null ? Number(mainPrice(product).market_usd) : null);
}

// Precio Chile (TCGMatch) de una carta en un idioma, si existe
export function clPrice(product, lang = 'EN') {
  return (product?.prices_cl || [])
    .filter(x => x.language === lang && x.market_clp)
    .sort((a, b) => String(b.updated_on || '').localeCompare(String(a.updated_on || '')))[0] || null;
}

/**
 * Precio en CLP de una carta en una variante e idioma.
 * source 'cl': usa TCGMatch si hay precio para ese idioma (ajustado por variante con la proporción de TCGplayer);
 *              si no hay, cae a TCGplayer × dólar.
 * source 'usd': siempre TCGplayer × dólar.
 * Devuelve { clp, from: 'tcgmatch' | 'tcgplayer' | null }
 */
export function priceClp(product, subType, lang, rate, source = 'cl') {
  const usdMain = mainPrice(product)?.market_usd;
  const usdSub = (product?.prices || []).find(x => x.sub_type === subType && x.market_usd != null)?.market_usd;
  if (source === 'cl') {
    const cl = clPrice(product, lang || 'EN');
    if (cl) {
      const ratio = usdSub != null && usdMain ? Number(usdSub) / Number(usdMain) : 1;
      return { clp: cl.market_clp * ratio, from: 'tcgmatch' };
    }
  }
  const u = usdSub ?? usdMain;
  return { clp: u != null ? Number(u) * rate : null, from: u != null ? 'tcgplayer' : null };
}

// Valor unitario en CLP de un ítem de la colección (tu precio propio manda)
export function unitClp(item, rate, source = 'cl') {
  if (item.sealed_status === 'abierto') return 0; // ya abierto: el costo sigue en lo invertido, pero no vale como sellado
  if (item.manual_price_clp != null) return Number(item.manual_price_clp);
  if (item.product?.custom) return Number(item.price_paid_clp) || 0; // producto propio: lo que pagaste
  return priceClp(item.product, item.sub_type, item.language || 'EN', rate, source).clp ?? 0;
}

export const subLabel = s => ({
  'Normal': 'Normal',
  'Holofoil': 'Holo',
  'Reverse Holofoil': 'Reverse Holo',
  '1st Edition Holofoil': '1ª Ed. Holo',
  '1st Edition': '1ª Edición',
  'Unlimited Holofoil': 'Unlimited Holo',
  'Unlimited': 'Unlimited',
}[s] || s);

// Eras aproximadas por fecha de lanzamiento (TCGplayer no entrega la serie)
const ERAS = [
  ['2025-09-01', 'Mega Evolution'],
  ['2023-03-01', 'Scarlet & Violet'],
  ['2020-02-01', 'Sword & Shield'],
  ['2017-02-01', 'Sun & Moon'],
  ['2014-02-01', 'XY'],
  ['2011-04-01', 'Black & White'],
  ['2010-02-01', 'HeartGold SoulSilver'],
  ['2007-05-01', 'Diamond & Pearl / Platinum'],
  ['2003-06-01', 'EX'],
  ['2001-09-01', 'e-Card'],
  ['2000-01-01', 'Neo'],
  ['1900-01-01', 'Clásicas (WotC)'],
];
export function eraFor(date) {
  if (!date) return 'Otros';
  const d = String(date).slice(0, 10);
  return (ERAS.find(([from]) => d >= from) || [null, 'Otros'])[1];
}

// Rareza → clase de color
export function rarityTone(r) {
  const x = String(r || '').toLowerCase(); // algunas cartas no traen rareza (null)
  if (/hyper|secret|gold|mega hyper|futuristic/.test(x)) return 'gold';
  if (/special illustration|sir/.test(x)) return 'sir';
  if (/illustration|art rare|character/.test(x)) return 'ir';
  if (/ultra|double|holo|ex|vmax|vstar|gx|ace|pikachu rare|shiny/.test(x)) return 'holo';
  if (/uncommon/.test(x)) return 'unc';
  if (/rare/.test(x)) return 'rare';
  return 'com';
}

export const CONDITIONS = [
  ['NM', 'Near Mint'], ['LP', 'Lightly Played'], ['MP', 'Moderately Played'], ['HP', 'Heavily Played'], ['DMG', 'Dañada'],
];
export const LANGUAGES = [
  ['EN', 'Inglés'], ['JP', 'Japonés'], ['ES', 'Español'], ['PT', 'Portugués'], ['FR', 'Francés'], ['DE', 'Alemán'], ['IT', 'Italiano'], ['KO', 'Coreano'], ['ZH', 'Chino'],
];

// Solo links https (o rutas propias). Cualquier otra cosa (javascript:, data:…) se descarta.
export function safeUrl(u) {
  if (!u) return null;
  const s = String(u).trim();
  if (s.startsWith('./') || (s.startsWith('/') && !s.startsWith('//'))) return s;
  try { return new URL(s).protocol === 'https:' ? s : null; } catch { return null; }
}

export const tcgplayerUrl = p => safeUrl(p?.url) || (p?.product_id && p.product_id < 5000000 ? `https://www.tcgplayer.com/product/${p.product_id}` : `https://www.tcgplayer.com/search/pokemon/product?q=${encodeURIComponent(p?.name || '')}`);

// Número tal como sale impreso en la carta (ej. "025/131"). TCGplayer ya lo entrega así.
export const cardNumber = p => (p?.kind === 'sealed' ? '' : (p?.number || ''));

// Versiones con patrón especial (Poké Ball, Master Ball…) que TCGplayer lista como producto aparte.
// En modo Básico no cuentan; en modo Master sí.
export const isAltPattern = p => /\b(poke ?ball|pok[eé] ball|master ?ball|energy symbol|ball pattern)\b/i.test(p?.name || '');

export const shortSub = s => ({
  'Normal': 'Normal', 'Holofoil': 'Holo', 'Reverse Holofoil': 'Reverse', '1st Edition Holofoil': '1ª Ed. Holo',
  '1st Edition': '1ª Ed.', 'Unlimited Holofoil': 'Holo', 'Unlimited': 'Unlimited',
}[s] || s);

export function loadPref(key, fallback) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } }
export function savePref(key, value) { try { localStorage.setItem(key, value); } catch { /* sin almacenamiento */ } }

// Link a TCGMatch: la ficha exacta si la tenemos; si no, la página del set (TCGMatch usa los nombres de set de TCGplayer)
export function tcgmatchUrl(product, lang = 'EN') {
  const cl = clPrice(product, lang) || (product?.prices_cl || []).find(x => x.source_url);
  if (safeUrl(cl?.source_url)) return safeUrl(cl.source_url);
  const set = product?.set?.name || '';
  if (set.includes(':')) return `https://tcgmatch.cl/cartas/pokemon/${set.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
  return 'https://tcgmatch.cl/cartas/pokemon';
}
