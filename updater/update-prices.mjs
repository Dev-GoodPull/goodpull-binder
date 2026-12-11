// =====================================================================
//  BINDER · Actualizador diario de catálogo y precios
//  Fuente: TCGCSV (tcgcsv.com), que republica cada día los precios de
//  TCGplayer. Dólar: mindicador.cl (dólar observado, Banco Central).
//
//  Respaldo: pokemontcg.io si TCGCSV falla. Nombres en español: data/es-names.json (TCGdex).
//
//  Además, cada día:
//   · publica el catálogo como archivos (la app no consulta la base de datos para el catálogo)
//   · genera las alertas de precio (Pro) y las envía como notificación push
//   · te manda un resumen por Telegram (y un aviso si algo falla o la base de datos se llena)
//
//  Uso:  SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node update-prices.mjs
//  Opciones:  --only=EN | --only=JP   --full (re-descarga productos de todos los sets)
//             --tcgmatch=precios.csv (o variable TCGMATCH_FEED con archivo o URL): importa precios Chile
//             --catalog-only (solo vuelve a publicar los archivos del catálogo)
//  Variables opcionales: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, POKEMONTCG_API_KEY, CATALOG_OUT_DIR
// =====================================================================
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { importTcgmatch } from './sources/tcgmatch.mjs';
import { fallbackPrices } from './sources/pokemontcg.mjs';
import { buildCatalog, publishCatalog, applySpanishNames } from './lib/catalog-files.mjs';
import { telegram, esc } from './lib/telegram.mjs';
import { sendPush, alertMessages } from './lib/push.mjs';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// --full y --catalog-only son opciones sin valor (quedan en true); --only=EN y --tcgmatch=archivo llevan valor
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.length ? v.join('=') : true]; }));
const CATEGORIES = [
  { id: 3, language: 'EN' },   // Pokémon
  { id: 85, language: 'JP' },  // Pokémon Japan
].filter(c => !args.only || c.language === args.only);

const BASE = 'https://tcgcsv.com/tcgplayer';
const UA = { 'User-Agent': 'binder-tcg-collection/1.0 (+personal collection tracker)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJSON(url, tries = 3) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return await res.json();
    } catch (e) {
      if (i === tries) throw new Error(`${url}: ${e.message}`);
      await sleep(1000 * i);
    }
  }
}

async function upsert(table, rows, onConflict) {
  for (let i = 0; i < rows.length; i += 1000) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + 1000), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

// ---------- Validación de datos externos ----------
// Solo aceptamos links https de los dominios esperados (evita que datos manipulados metan links peligrosos)
function safeUrl(u, hosts) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && hosts.some(h => x.hostname === h || x.hostname.endsWith('.' + h)) ? x.href : null;
  } catch { return null; }
}
const TCGP_HOSTS = ['tcgplayer.com'];
const price = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e7 ? Math.round(v * 100) / 100 : null);

// ---------- Clasificar productos (carta vs sellado) ----------
const ext = (p, key) => p.extendedData?.find(e => e.name === key)?.value ?? null;
const SEALED_WORDS = /booster|box|bundle|collection|tin|deck|blister|pack|case|premium|elite trainer|etb|display|build & battle|kit|binder|portfolio|sleeves|playmat|coin|pin|figure|stadium/i;

// Las cartas de código online no son coleccionables: no se guardan
const isCodeCard = p => /code card/i.test(String(p.name || '')) || /^code card$/i.test(String(ext(p, 'Rarity') || ''));

function toProduct(p, groupId) {
  const number = ext(p, 'Number');
  const rarity = ext(p, 'Rarity');
  const isCard = Boolean(number) || Boolean(rarity && !/^(none|code card)$/i.test(rarity) && !SEALED_WORDS.test(p.name));
  const n = number ? parseInt(String(number).replace(/^[^0-9]*/, ''), 10) : null;
  const extended = Object.fromEntries((p.extendedData || []).map(e => [e.name, e.value]));
  return {
    product_id: p.productId,
    group_id: groupId,
    kind: isCard ? 'card' : 'sealed',
    name: String(p.name || '').slice(0, 300),
    clean_name: p.cleanName ? String(p.cleanName).slice(0, 300) : null,
    number,
    number_sort: Number.isFinite(n) ? n : null,
    rarity,
    card_type: ext(p, 'Card Type'),
    image_url: safeUrl(p.imageUrl, TCGP_HOSTS),
    url: safeUrl(p.url, TCGP_HOSTS),
    extended,
    updated_at: new Date().toISOString(),
  };
}

// ---------- Dólar ----------
async function updateFx() {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const j = await getJSON('https://mindicador.cl/api/dolar');
    const v = j?.serie?.[0]?.valor;
    if (v > 300 && v < 3000) {
      await upsert('fx_rates', [{ day: today, usd_clp: v, source: 'mindicador.cl (dólar observado)' }], 'day');
      return v;
    }
  } catch (e) { console.warn('mindicador falló:', e.message); }
  const j = await getJSON('https://open.er-api.com/v6/latest/USD');
  const v = j?.rates?.CLP;
  if (!(v > 300 && v < 3000)) throw new Error(`Dólar fuera de rango (${v}); no se actualiza para no dañar los valores`);
  await upsert('fx_rates', [{ day: today, usd_clp: v, source: 'open.er-api.com' }], 'day');
  return v;
}

// ---------- Principal ----------
const ES = JSON.parse(fs.readFileSync(new URL('./data/es-names.json', import.meta.url), 'utf8'));
const report = { fallbackSets: [], failedSets: [], tcgcsvDown: false };

async function setsFromDb(cat) {
  const { data, error } = await db.from('sets').select('group_id, name, modified_on').eq('category_id', cat.id);
  if (error) throw error;
  return data.map(s => ({ groupId: s.group_id, name: s.name, modifiedOn: s.modified_on, fromDb: true }));
}

async function groupPrices(cat, g, productIds) {
  const today = new Date().toISOString().slice(0, 10);
  try {
    if (report.tcgcsvDown) throw new Error('TCGCSV no disponible');
    const prices = (await getJSON(`${BASE}/${cat.id}/${g.groupId}/prices`)).results || [];
    // Solo precios de productos que existen en el catálogo, con valores razonables
    return prices.filter(p => productIds.has(p.productId)).map(p => ({
      product_id: p.productId,
      sub_type: String(p.subTypeName || 'Normal').slice(0, 40),
      market_usd: price(p.marketPrice), low_usd: price(p.lowPrice), mid_usd: price(p.midPrice),
      high_usd: price(p.highPrice), direct_low_usd: price(p.directLowPrice), updated_on: today,
    }));
  } catch (e) {
    if (cat.language !== 'EN') { report.failedSets.push(g.name); return []; }
    // Respaldo: pokemontcg.io (versión principal de cada carta)
    try {
      const { data, error } = await db.from('products').select('product_id, name, number, kind').eq('group_id', g.groupId);
      if (error) throw error;
      const rows = await fallbackPrices(g, data);
      if (rows.length) report.fallbackSets.push(g.name); else report.failedSets.push(g.name);
      return rows;
    } catch {
      report.failedSets.push(g.name);
      return [];
    }
  }
}

async function updateCatalogAndPrices() {
  // sets ya guardados (para saltar productos sin cambios)
  const known = new Map();
  {
    const { data, error } = await db.from('sets').select('group_id, modified_on');
    if (error) throw error;
    data.forEach(s => known.set(s.group_id, s.modified_on));
  }

  // Ids de productos que ya existen (para guardar solo precios de productos conocidos)
  const productIds = new Set();
  const groupsWithProducts = new Set(); // sets que ya tienen sus cartas guardadas
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('products').select('product_id, group_id').order('product_id').range(from, from + 999);
    if (error) throw error;
    data.forEach(p => { productIds.add(p.product_id); groupsWithProducts.add(p.group_id); });
    if (data.length < 1000) break;
  }

  let totalProducts = 0, totalPrices = 0;
  for (const cat of CATEGORIES) {
    let groups;
    try {
      groups = (await getJSON(`${BASE}/${cat.id}/groups`)).results || [];
    } catch (e) {
      // TCGCSV caído: se siguen actualizando los precios con el respaldo, usando los sets que ya conocemos
      console.warn(`TCGCSV no responde (${e.message}). Uso el respaldo.`);
      report.tcgcsvDown = true;
      groups = await setsFromDb(cat);
    }
    console.log(`\n[${cat.language}] ${groups.length} sets`);

    if (!report.tcgcsvDown) {
      await upsert('sets', groups.map(g => ({
        group_id: g.groupId,
        category_id: cat.id,
        language: cat.language,
        name: g.name,
        abbreviation: g.abbreviation ?? null,
        is_supplemental: !!g.isSupplemental,
        published_on: g.publishedOn ? g.publishedOn.slice(0, 10) : null,
        modified_on: g.modifiedOn ?? null,
      })), 'group_id');
    }

    for (const [i, g] of groups.entries()) {
      // Un set sin cartas guardadas siempre se vuelve a descargar (ej. si una ejecución anterior se cortó a medias)
      const changed = !g.fromDb && (args.full || !known.has(g.groupId) || !groupsWithProducts.has(g.groupId) ||
        (g.modifiedOn && new Date(g.modifiedOn) > new Date(known.get(g.groupId) || 0)));

      if (changed) {
        try {
          const products = (await getJSON(`${BASE}/${cat.id}/${g.groupId}/products`)).results || [];
          const keep = products.filter(p => !isCodeCard(p));   // las cartas de código no se guardan
          await upsert('products', keep.map(p => toProduct(p, g.groupId)), 'product_id');
          keep.forEach(p => productIds.add(p.productId));     // solo precios de productos guardados
          totalProducts += keep.length;
        } catch (e) {
          console.warn(`  Productos de ${g.name}: ${e.message}`);
        }
      }

      const rows = await groupPrices(cat, g, productIds);
      if (rows.length) {
        try {
          await upsert('prices', rows, 'product_id,sub_type');
          totalPrices += rows.length;
        } catch (e) {
          // Un set con problemas no detiene la actualización de los demás
          console.warn(`  Precios de ${g.name}: ${e.message}`);
          report.failedSets.push(g.name);
        }
      }
      if (i % 20 === 0) process.stdout.write(`  ${i + 1}/${groups.length} ${g.name}\n`);
      await sleep(120); // amable con el servidor
    }
  }
  return { totalProducts, totalPrices };
}

async function main() {
  const t0 = Date.now();
  let fx = null, totals = { totalProducts: 0, totalPrices: 0 }, tcgmatch = null;

  if (!args['catalog-only']) {
    fx = await updateFx();
    console.log(`Dólar: $${fx} CLP`);
    totals = await updateCatalogAndPrices();

    // Precios Chile (TCGMatch): si hay archivo o URL configurado
    const feed = args.tcgmatch || process.env.TCGMATCH_FEED;
    if (feed) {
      tcgmatch = await importTcgmatch(db, feed);
      console.log(`TCGMatch: ${tcgmatch.matched} de ${tcgmatch.total} precios cruzados con el catálogo`);
      if (tcgmatch.missed.length) console.log('  Sin cruce (ejemplos):', tcgmatch.missed.slice(0, 5).map(m => `${m.set} ${m.number}`).join(' · '));
    }

    const s1 = await db.rpc('refresh_set_stats'); if (s1.error) throw s1.error;
    const s2 = await db.rpc('daily_snapshot');    if (s2.error) throw s2.error;
  }

  // Catálogo como archivos (lo que lee la app) + nombres en español en la base de datos
  const cat = await buildCatalog(db, ES);
  const pub = await publishCatalog(db, cat.files, { outDir: process.env.CATALOG_OUT_DIR });
  const esChanged = await applySpanishNames(db, cat.esSets, cat.esProducts);
  console.log(`Catálogo publicado: ${pub.files} archivos (${pub.mb} MB) · ${cat.stats.sets} sets · ${cat.stats.products} productos · nombres ES actualizados: ${esChanged}`);

  // Alertas de precio (Pro) → notificación push agrupada por usuario
  let alerts = [], push = { sent: 0 };
  if (!args['catalog-only']) {
    const r = await db.rpc('generate_price_alerts');
    if (r.error) throw r.error;
    alerts = r.data || [];
    try {
      push = await sendPush({ supabaseUrl: SUPABASE_URL, serviceKey: SUPABASE_SERVICE_ROLE_KEY, messages: alertMessages(alerts) });
    } catch (e) {
      console.warn('Push de alertas:', e.message);
      push = { sent: 0, error: e.message };
    }
    console.log(`Alertas de precio: ${alerts.length} · push enviados: ${push.sent ?? 0}${push.reason ? ` (${push.reason})` : ''}`);
  }

  // Resumen diario para ti
  const secs = Math.round((Date.now() - t0) / 1000);
  console.log(`\nListo en ${secs} s · ${totals.totalProducts} productos · ${totals.totalPrices} precios`);
  const { data: sum } = await db.rpc('admin_summary');
  const lines = [
    `📱 <b>GoodPull Binder · resumen diario</b>`,
    fx ? `Precios: ${totals.totalPrices.toLocaleString('es-CL')} actualizados · dólar $${Math.round(fx)}` : 'Catálogo republicado',
  ];
  if (report.tcgcsvDown) lines.push('⚠️ TCGCSV no respondió: se usó el respaldo pokemontcg.io');
  if (report.fallbackSets.length) lines.push(`↪️ Respaldo usado en ${report.fallbackSets.length} sets`);
  if (report.failedSets.length) lines.push(`⚠️ Sin precio nuevo hoy: ${report.failedSets.length} sets (${esc(report.failedSets.slice(0, 5).join(', '))}${report.failedSets.length > 5 ? '…' : ''})`);
  if (tcgmatch) lines.push(`Precios Chile: ${tcgmatch.matched} de ${tcgmatch.total}`);
  if (alerts.length) lines.push(`Alertas de precio: ${alerts.length}`);
  if (push.error) lines.push(`⚠️ Las notificaciones no salieron: ${esc(push.error)}`);
  if (sum) {
    lines.push(`Usuarios: ${sum.users_total} (+${sum.users_new_24h} hoy) · Pro: ${sum.pro_active} (+${sum.pro_new_24h}${sum.pro_lost_24h ? `, −${sum.pro_lost_24h}` : ''})`);
    if (sum.errors_24h) lines.push(`Errores en la app: ${sum.errors_24h}\n` + sum.top_errors.map(e => `  · ${esc(e.message)} (${e.n})`).join('\n'));
    const pct = sum.db_limit_mb ? Math.round((sum.db_used_mb / sum.db_limit_mb) * 100) : 0;
    lines.push(`Base de datos: ${sum.db_used_mb} MB de ${sum.db_limit_mb} MB (${pct}%)`);
    if (pct >= 80) lines.push(`🚨 La base de datos está al ${pct}%: sube el plan o el disco en Supabase pronto.`);
  }
  lines.push(`Tiempo: ${Math.round(secs / 60)} min`);
  await telegram(lines.join('\n'));
}

main().catch(async e => {
  console.error(e);
  await telegram(`📱 ❌ <b>Falló la actualización diaria de GoodPull Binder</b>\n${esc(e.message || e)}\nLa app sigue funcionando con los precios de ayer.`);
  process.exit(1);
});
