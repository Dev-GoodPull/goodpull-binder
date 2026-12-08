// Nombres oficiales en español desde la base pública de TCGdex (github.com/tcgdex/cards-database).
// Cada set de TCGdex trae su número de grupo de TCGplayer y cada carta su número de producto,
// así que el cruce con nuestro catálogo es exacto (sin adivinar por nombre).
import fs from 'node:fs';
import path from 'node:path';

const STR = String.raw`"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'`;
const unq = m => (m ? (m[1] ?? m[2]).replace(/\\n/g, ' ').replace(/\\(.)/g, '$1') : null);
const field = (block, lang) => unq(new RegExp(`\\b${lang}\\s*:\\s*(?:${STR})`).exec(block || ''));

// Primer bloque "name: { ... }" del archivo (el de la carta o del set, no el de los ataques)
function firstNameBlock(src) {
  const i = src.search(/\bname\s*:\s*\{/);
  if (i < 0) return null;
  const j = src.indexOf('}', i);
  return src.slice(i, j + 1);
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/pocket/i.test(e.name)) walk(p, out); } else if (e.name.endsWith('.ts')) out.push(p);
  }
  return out;
}

/**
 * @param {string} dataDir carpeta "data" de tcgdex/cards-database
 * @returns {{ sets: Record<string,string>, products: Record<string,string>, numbers: Record<string,string>, dex: Record<string,string> }}
 *   sets: grupo TCGplayer → nombre del set en español
 *   products: producto TCGplayer → nombre de la carta en español
 *   numbers: "grupo|número" → nombre en español (respaldo cuando la carta no trae su producto)
 *   dex: grupo TCGplayer → ruta de imágenes en TCGdex ("sv/sv08.5")
 */
export function buildSpanishNames(dataDir) {
  const files = walk(dataDir);
  const setByPath = new Map(); // ruta del set sin .ts → { group, es }
  const sets = {}, products = {}, numbers = {}, dex = {};
  const serieId = new Map(); // archivo de la serie → id ("sv")
  const idOf = src => unq(new RegExp(`\\bid\\s*:\\s*(?:${STR})`).exec(src));
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    if (/const \w+\s*:\s*Serie\b/.test(src)) serieId.set(f, idOf(src));
  }
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/const \w+\s*:\s*Set\b/.test(src)) continue;
    const es = field(firstNameBlock(src), 'es');
    const tp = /thirdParty\s*:\s*\{[^}]*?tcgplayer\s*:\s*(\d+)/.exec(src);
    const group = tp ? Number(tp[1]) : null;
    setByPath.set(f.slice(0, -3), { group, es });
    if (group && es) sets[group] = es;
    // Ruta de las imágenes en TCGdex ("sv/sv08.5"): símbolo de la expansión y foto de respaldo de cada carta
    const sid = idOf(src), ser = serieId.get(path.dirname(f) + '.ts');
    if (group && sid && ser && /^[\w.-]+$/.test(sid + ser)) dex[group] = `${ser}/${sid}`;
  }
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/const \w+\s*:\s*Card\b/.test(src)) continue;
    const set = setByPath.get(path.dirname(f));
    const es = field(firstNameBlock(src), 'es');
    if (!es) continue;
    for (const m of src.matchAll(/tcgplayer\s*:\s*(\d+)/g)) products[m[1]] = es;
    if (set?.group) {
      const num = path.basename(f, '.ts').toLowerCase().replace(/^([a-z]*)0+(\d)/, '$1$2');
      numbers[`${set.group}|${num}`] = es;
    }
  }
  return { sets, products, numbers, dex };
}

// Número de carta normalizado como lo guarda TCGdex ("001/131" → "1", "TG05/TG30" → "tg5")
export const esNumberKey = (group, number) =>
  `${group}|${String(number || '').split('/')[0].toLowerCase().replace(/\s+/g, '').replace(/^([a-z]*)0+(\d)/, '$1$2')}`;

/** Nombre en español de un producto del catálogo, o null si no hay traducción oficial */
export function spanishNameFor(es, p) {
  if (!es) return null;
  return es.products[p.product_id] || (p.number ? es.numbers[esNumberKey(p.group_id, p.number)] : null) || null;
}
