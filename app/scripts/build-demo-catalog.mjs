// Arma el catálogo de la DEMO con el catálogo real de TCGplayer (vía TCGCSV, categoría 3 = inglés).
// Uso: node scripts/build-demo-catalog.mjs <tcgcsv-latest.json> <carpeta-precios-por-grupo> <sets.json>
// Salida: public/demo/index.json (sets + dólar), public/demo/search.json (índice de búsqueda)
//         y un archivo por serie (public/demo/<serie>.json) que la app carga solo cuando se abre.
// La app real NO usa esto: carga el catálogo desde Supabase (lo llena updater/update-prices.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { seriesOf, setCode, groupCards, parentNameOf, subsetLabel, SUBSET_ES } from '../src/lib/catalog.js';
import { spanishNameFor } from '../../updater/sources/tcgdex.mjs';

// Nombres oficiales en español (los genera updater/build-es-names.mjs desde TCGdex)
const ES = JSON.parse(fs.readFileSync(new URL('../../updater/data/es-names.json', import.meta.url), 'utf8'));

const [, , catalogFile, pricesDir, setsFile] = process.argv;
if (!catalogFile || !pricesDir || !setsFile) { console.error('Faltan argumentos'); process.exit(1); }
const OUT = path.resolve('public/demo');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const cat = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
const items = cat.items;

// ---- Precios por versión (Normal / Holofoil / Reverse Holofoil / 1st Edition…) ----
const subPrices = new Map(); // product_id → Map(sub_type → usd)
for (const gid of fs.readdirSync(pricesDir)) {
  const f = path.join(pricesDir, gid, 'prices');
  if (!fs.existsSync(f)) continue;
  for (const r of JSON.parse(fs.readFileSync(f, 'utf8')).results || []) {
    if (!subPrices.has(r.productId)) subPrices.set(r.productId, new Map());
    subPrices.get(r.productId).set(r.subTypeName, r.marketPrice ?? r.midPrice ?? null);
  }
}

// ---- Fechas de lanzamiento ----
const norm = s => String(s || '').toLowerCase()
  .replace(/^(me|mee|sv|sve|swsh)\d*:\s*/, '').replace(/^(sm|xy)\s*-\s*/, '').replace(/^ex\s+/, '')
  .replace(/pokémon|pokemon/g, '').replace(/\band\b/g, '&').replace(/scarlet & violet 151/, '151')
  .replace(/base set$/, 'base').replace(/[^a-z0-9&]+/g, ' ').trim();
const dates = new Map();
for (const s of JSON.parse(fs.readFileSync(setsFile, 'utf8'))) {
  const k = norm(s.name);
  const d = s.releaseDate.replace(/\//g, '-');
  if (!dates.has(k) || d < dates.get(k)) dates.set(k, d);
}

// ---- Productos por grupo ----
const groups = new Map();
for (const it of items) {
  if (!groups.has(it.groupId)) groups.set(it.groupId, { name: it.set, products: [] });
  const sp = subPrices.get(it.tcgplayerProductId) || new Map();
  if (it.printing && it.price != null) sp.set(it.printing, it.price); // precio más reciente (27-sep) de su impresión
  const prices = [...sp.entries()].map(([sub_type, market_usd]) => ({ sub_type, market_usd }));
  const n = it.number ? parseInt(String(it.number).replace(/^[^0-9]*/, ''), 10) : null;
  groups.get(it.groupId).products.push({
    product_id: it.tcgplayerProductId, group_id: it.groupId,
    kind: it.kind === 'sealed' ? 'sealed' : 'card',
    name: it.name, number: it.number || null, number_sort: Number.isFinite(n) ? n : null,
    rarity: it.rarity || null, card_type: null,
    image_url: `https://tcgplayer-cdn.tcgplayer.com/product/${it.tcgplayerProductId}_200w.jpg`,
    url: `https://www.tcgplayer.com/product/${it.tcgplayerProductId}`,
    prices,
    name_es: spanishNameFor(ES, { product_id: it.tcgplayerProductId, group_id: it.groupId, number: it.number }) || undefined,
  });
}

// Nombres que TCGplayer escribe distinto (solo para ordenar la demo; la app real usa publishedOn de TCGplayer)
const ALIAS = {
  'Expedition': 'Expedition Base Set', 'Triumphant': 'HS—Triumphant', 'Unleashed': 'HS—Unleashed', 'Undaunted': 'HS—Undaunted',
  'HeartGold SoulSilver': 'HeartGold & SoulSilver', 'XY Base Set': 'XY', 'SM Base Set': 'Sun & Moon',
  'SWSH01: Sword & Shield Base Set': 'Sword & Shield', 'SV01: Scarlet & Violet Base Set': 'Scarlet & Violet',
  'Base Set (Shadowless)': 'Base', 'Generations: Radiant Collection': 'Generations', 'Legendary Treasures: Radiant Collection': 'Legendary Treasures',
  'WoTC Promo': 'Wizards Black Star Promos', 'Best of Promos': 'Best of Game', 'Nintendo Promos': 'Nintendo Black Star Promos',
  'Diamond and Pearl Promos': 'DP Black Star Promos', 'HGSS Promos': 'HGSS Black Star Promos', 'Black and White Promos': 'BW Black Star Promos',
  'XY Promos': 'XY Black Star Promos', 'SM Promos': 'SM Black Star Promos', 'SWSH: Sword & Shield Promo Cards': 'SWSH Black Star Promos',
  'SV: Scarlet & Violet Promo Cards': 'Scarlet & Violet Black Star Promos', "McDonald's 25th Anniversary Promos": "McDonald's Collection 2021",
  'EX Trainer Kit 1: Latias & Latios': 'EX Trainer Kit Latias', 'EX Trainer Kit 2: Plusle & Minun': 'EX Trainer Kit 2 Plusle',
};
for (const y of [2011, 2012, 2014, 2015, 2016, 2017, 2018, 2019, 2022]) ALIAS[`McDonald's Promos ${y}`] = `McDonald's Collection ${y}`;
for (const [tcg, ref] of Object.entries(ALIAS)) if (dates.has(norm(ref))) dates.set(norm(tcg), dates.get(norm(ref)));
// Kits sin fecha en la referencia: fecha aproximada solo para el orden
Object.entries({
  'EX Battle Stadium': '2004-01-01', 'DP Trainer Kit: Manaphy & Lucario': '2008-06-01', 'HGSS Trainer Kit: Gyarados & Raichu': '2010-05-01',
  'BW Trainer Kit: Excadrill & Zoroark': '2011-11-01', 'XY Trainer Kit: Sylveon & Noivern': '2014-11-01', 'XY Trainer Kit: Bisharp & Wigglytuff': '2015-02-01',
  'XY Trainer Kit: Latias & Latios': '2015-11-01', 'XY Trainer Kit: Pikachu Libre & Suicune': '2016-11-01',
  'SM Trainer Kit: Lycanroc & Alolan Raichu': '2017-08-01', 'SM Trainer Kit: Alolan Sandslash & Alolan Ninetales': '2018-03-01',
}).forEach(([n, d]) => dates.set(norm(n), d));

// Fecha: por nombre; si no calza, se interpola con el grupo más cercano (los ids de TCGplayer son cronológicos)
const gids = [...groups.keys()].sort((a, b) => a - b);
const known = gids.filter(g => dates.has(norm(groups.get(g).name)));
const published = g => {
  const d = dates.get(norm(groups.get(g).name));
  if (d) return d;
  const prev = [...known].reverse().find(k => k < g);
  return prev ? dates.get(norm(groups.get(prev).name)) : '1999-01-01';
};

const sets = [];
const chunks = new Map();
const slug = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
let matched = 0;
for (const g of gids) {
  const { name, products } = groups.get(g);
  if (dates.has(norm(name))) matched++;
  const set = { group_id: g, category_id: 3, language: 'EN', name, abbreviation: setCode({ name }), published_on: published(g) };
  set.name_es = ES.sets[g] || undefined;
  set.dex = ES.dex?.[g] || undefined; // símbolo y fotos de respaldo (TCGdex)
  set.series = seriesOf(set);
  const cards = groupCards(products);
  set.card_count = cards.length;
  set.sealed_count = products.filter(p => p.kind === 'sealed').length;
  set.set_value_usd = Math.round(cards.reduce((t, c) => t + Math.max(0, ...c.base.prices.map(x => x.market_usd || 0)), 0) * 100) / 100;
  set.chunk = slug(set.series);
  sets.push(set);
  if (!chunks.has(set.chunk)) chunks.set(set.chunk, []);
  chunks.get(set.chunk).push(...products);
}

// Subcolecciones sin nombre propio en español: nombre de su expansión + "Galería de Entrenadores", etc.
for (const s of sets) {
  if (s.name_es) continue;
  const parent = sets.find(x => x.name === parentNameOf(s));
  const lbl = subsetLabel(s);
  if (parent?.name_es && lbl) s.name_es = `${parent.name_es}: ${SUBSET_ES[lbl.toLowerCase()] || lbl}`;
}

for (const [c, products] of chunks) fs.writeFileSync(path.join(OUT, `${c}.json`), JSON.stringify(products));
const esOf = new Map([...chunks.values()].flat().map(p => [p.product_id, p.name_es]));
fs.writeFileSync(path.join(OUT, 'search.json'), JSON.stringify(items.map(i => {
  const r = [i.tcgplayerProductId, i.groupId, i.name, i.number || ''];
  const es = esOf.get(i.tcgplayerProductId);
  if (es && es !== i.name.replace(/\s+-\s+\S+$/, '')) r.push(es);
  return r;
})));
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({
  demo: true, asOf: cat.asOf,
  fx: { usd_clp: 942, day: cat.asOf, source: 'referencia (demo)' },
  sets,
}));
console.log(`${sets.length} sets · ${items.length} productos · ${chunks.size} series · fechas por nombre: ${matched}`);
for (const [c, p] of chunks) console.log(' ', c, p.length, (fs.statSync(path.join(OUT, `${c}.json`)).size / 1e6).toFixed(2) + 'MB');
console.log('  search', (fs.statSync(path.join(OUT, 'search.json')).size / 1e6).toFixed(2) + 'MB');
