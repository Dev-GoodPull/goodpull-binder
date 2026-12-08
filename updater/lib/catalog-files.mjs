// Publica el catálogo como ARCHIVOS (mejora de capacidad): la app lee colecciones, cartas y precios
// desde estos archivos (red de distribución) y la base de datos solo atiende los datos de cada usuario.
//   index.json   sets + dólar + fecha (la app lo consulta al abrir)
//   search.json  índice de búsqueda [producto, set, nombre, número, nombre en español]
//   <serie>.json productos de una serie con sus precios (se descarga solo al abrir esa serie)
// Destino: Supabase Storage (bucket público "catalog") y, opcional, una carpeta para Cloudflare Pages.
import fs from 'node:fs';
import path from 'node:path';
import { seriesOf, setCode, parentNameOf, subsetLabel, SUBSET_ES } from '../../app/src/lib/catalog.js';
import { spanishNameFor } from '../sources/tcgdex.mjs';

const BUCKET = 'catalog';
const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const imgOf = id => `https://tcgplayer-cdn.tcgplayer.com/product/${id}_200w.jpg`;

async function readAll(db, table, columns, order) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(columns).order(order).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

/** Arma los archivos del catálogo en memoria. Devuelve { files: Map<nombre, objeto>, esSets, esProducts, stats } */
export async function buildCatalog(db, es) {
  const [sets, products, prices, pricesCl, fxRows] = await Promise.all([
    readAll(db, 'sets', 'group_id, category_id, language, name, abbreviation, published_on, card_count, sealed_count, set_value_usd', 'group_id'),
    readAll(db, 'products', 'product_id, group_id, kind, name, number, number_sort, rarity, card_type, image_url', 'product_id'),
    readAll(db, 'prices', 'product_id, sub_type, market_usd', 'product_id'),
    readAll(db, 'prices_cl', 'product_id, language, min_clp, market_clp, max_clp, source_url, updated_on', 'product_id'),
    db.from('fx_rates').select('day, usd_clp, source').order('day', { ascending: false }).limit(1).then(r => r.data || []),
  ]);

  const priceBy = new Map();
  for (const p of prices) {
    if (!priceBy.has(p.product_id)) priceBy.set(p.product_id, []);
    priceBy.get(p.product_id).push({ sub_type: p.sub_type, market_usd: p.market_usd === null ? null : Number(p.market_usd) });
  }
  const clBy = new Map();
  for (const p of pricesCl) {
    const { product_id, ...rest } = p;
    if (!clBy.has(product_id)) clBy.set(product_id, []);
    clBy.get(product_id).push(rest);
  }

  // Sets: serie, código, nombre en español (subcolecciones sin nombre propio: "<expansión>: Galería de Entrenadores")
  const esSets = {};
  const outSets = sets.map(s => {
    const set = { ...s, set_value_usd: s.set_value_usd === null ? null : Number(s.set_value_usd) };
    set.abbreviation = setCode(s) || s.abbreviation || null;
    if (es?.sets?.[s.group_id]) set.name_es = es.sets[s.group_id];
    if (es?.dex?.[s.group_id]) set.dex = es.dex[s.group_id]; // símbolo y fotos de respaldo (TCGdex)
    set.series = seriesOf(set);
    set.chunk = slug(set.series) + (s.language === 'JP' ? '-jp' : '');
    return set;
  });
  for (const s of outSets) {
    if (s.name_es || s.language !== 'EN') continue;
    const parent = outSets.find(x => x.name === parentNameOf(s));
    const lbl = subsetLabel(s);
    if (parent?.name_es && lbl) s.name_es = `${parent.name_es}: ${SUBSET_ES[lbl.toLowerCase()] || lbl}`;
  }
  for (const s of outSets) if (s.name_es) esSets[s.group_id] = s.name_es;

  // Productos agrupados por serie
  const setBy = new Map(outSets.map(s => [s.group_id, s]));
  const chunks = new Map();
  const search = [];
  const esProducts = {};
  for (const p of products) {
    const s = setBy.get(p.group_id);
    if (!s) continue;
    const item = { product_id: p.product_id, group_id: p.group_id, kind: p.kind, name: p.name, number: p.number, number_sort: p.number_sort, rarity: p.rarity, card_type: p.card_type, prices: priceBy.get(p.product_id) || [] };
    // La foto y el link siguen el formato estándar de TCGplayer: solo se guardan si son distintos (archivos más livianos)
    if (p.image_url && p.image_url !== imgOf(p.product_id)) item.image_url = p.image_url;
    if (!p.image_url) item.image_url = null;
    const cl = clBy.get(p.product_id);
    if (cl) item.prices_cl = cl;
    const nameEs = s.language === 'EN' ? spanishNameFor(es, p) : null;
    if (nameEs) { item.name_es = nameEs; esProducts[p.product_id] = nameEs; }
    if (!chunks.has(s.chunk)) chunks.set(s.chunk, []);
    chunks.get(s.chunk).push(item);
    const row = [p.product_id, p.group_id, p.name, p.number || ''];
    if (nameEs && nameEs !== p.name.replace(/\s+-\s+\S+$/, '')) row.push(nameEs);
    search.push(row);
  }

  const asOf = new Date().toISOString().slice(0, 16) + 'Z';
  const fx = fxRows[0] ? { usd_clp: Number(fxRows[0].usd_clp), day: fxRows[0].day, source: fxRows[0].source } : null;
  const files = new Map();
  for (const [name, list] of chunks) files.set(`${name}.json`, list);
  files.set('search.json', search);
  files.set('index.json', { asOf, fx, sets: outSets }); // siempre al final: la app lo lee primero
  return { files, esSets, esProducts, stats: { sets: outSets.length, products: products.length, chunks: chunks.size } };
}

/** Publica en Supabase Storage (y opcionalmente en una carpeta local para Cloudflare Pages) */
export async function publishCatalog(db, files, { outDir } = {}) {
  const { data: bucket } = await db.storage.getBucket(BUCKET);
  if (!bucket) {
    const { error } = await db.storage.createBucket(BUCKET, { public: true, allowedMimeTypes: ['application/json'], fileSizeLimit: 20 * 1024 * 1024 });
    if (error && !/exists/i.test(error.message)) throw new Error(`No se pudo crear el bucket "${BUCKET}": ${error.message}`);
  }
  if (outDir) fs.mkdirSync(outDir, { recursive: true });
  let bytes = 0;
  // index.json va al final: así nadie ve un índice nuevo apuntando a archivos que aún no se suben
  const order = [...files.keys()].filter(n => n !== 'index.json').concat('index.json');
  for (const name of order) {
    const body = Buffer.from(JSON.stringify(files.get(name)));
    bytes += body.length;
    if (outDir) fs.writeFileSync(path.join(outDir, name), body);
    const { error } = await db.storage.from(BUCKET).upload(name, body, {
      // Caché corta e igual para todos: un índice nuevo nunca apunta a archivos de series viejos por más de unos minutos.
      // (La app además guarda cada archivo en el celular según la fecha del catálogo, así que no los descarga dos veces.)
      contentType: 'application/json', upsert: true, cacheControl: '120',
    });
    if (error) throw new Error(`Subiendo ${name}: ${error.message}`);
  }
  return { files: order.length, mb: Math.round(bytes / 1e5) / 10 };
}

/** Carga los nombres en español en la base de datos (los usan las alertas de precio) */
export async function applySpanishNames(db, esSets, esProducts) {
  let changed = 0;
  const entries = Object.entries(esProducts);
  for (let i = 0; i < entries.length || i === 0; i += 5000) {
    const { data, error } = await db.rpc('apply_es_names', {
      set_names: i === 0 ? esSets : {},
      product_names: Object.fromEntries(entries.slice(i, i + 5000)),
    });
    if (error) throw new Error(`apply_es_names: ${error.message}`);
    changed += data || 0;
    if (!entries.length) break;
  }
  return changed;
}
