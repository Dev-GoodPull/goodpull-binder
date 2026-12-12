// Catálogo leído desde ARCHIVOS (no desde la base de datos).
// El actualizador diario publica: index.json (sets + dólar), search.json (índice de búsqueda) y un archivo por serie.
// Así la base de datos solo atiende los datos de cada usuario (mejora de capacidad) y el catálogo queda
// guardado en el celular para abrir al instante y funcionar sin señal.
import { idbGet, idbSet } from './idb.js';

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function createCatalogSource(baseUrl) {
  const base = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  let index = null;
  let starting = null;
  let search = null;
  const chunks = new Map();
  const byId = new Map();
  const byGroup = new Map();
  let setById = new Map();

  // Descarga con respaldo en el celular: si no hay señal, usa la última copia guardada
  async function fetchCached(file, version) {
    const key = `cat:${file}`;
    try {
      const r = await fetch(base + file + (version ? `?v=${encodeURIComponent(version)}` : ''), { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      idbSet(key, { version, data });
      return data;
    } catch {
      const saved = await idbGet(key);
      if (saved?.data) return saved.data;
      throw new Error('No se pudo cargar el catálogo. Revisa tu conexión.');
    }
  }

  // Si la copia guardada es de hoy, ni siquiera consulta la red
  async function cachedIfCurrent(file, version) {
    const saved = await idbGet(`cat:${file}`);
    if (saved && version && saved.version === version) return saved.data;
    return fetchCached(file, version);
  }

  function ready() {
    if (!starting) starting = (async () => {
      index = await fetchCached('index.json');
      setById = new Map(index.sets.map(s => [s.group_id, s]));
    })().catch(e => { starting = null; throw e; });
    return starting;
  }

  function ensureChunk(name) {
    if (!chunks.has(name)) {
      chunks.set(name, cachedIfCurrent(`${name}.json`, index.asOf).then(list => {
        for (const p of list) {
          // Los archivos omiten la foto y el link cuando siguen el formato estándar de TCGplayer (más livianos)
          if (p.image_url === undefined) p.image_url = `https://tcgplayer-cdn.tcgplayer.com/product/${p.product_id}_200w.jpg`;
          if (!p.url) p.url = `https://www.tcgplayer.com/product/${p.product_id}`;
          byId.set(p.product_id, p);
          if (!byGroup.has(p.group_id)) byGroup.set(p.group_id, []);
          byGroup.get(p.group_id).push(p);
        }
      }).catch(e => { chunks.delete(name); throw e; }));
    }
    return chunks.get(name);
  }

  const ensureGroups = async gids => {
    await ready();
    const names = [...new Set(gids.map(g => setById.get(g)?.chunk).filter(Boolean))];
    await Promise.all(names.map(ensureChunk));
  };

  async function searchIndex() {
    await ready();
    if (!search) search = cachedIfCurrent('search.json', index.asOf).catch(e => { search = null; throw e; });
    return search;
  }
  // Código del set: el que viene impreso abajo en la carta (POR, PRE, MEW…) o la abreviación de TCGplayer (ME03, SV08…)
  const PRINTED = {
    svi: 'Scarlet & Violet Base Set', pal: 'Paldea Evolved', obf: 'Obsidian Flames', mew: 'Scarlet & Violet 151', par: 'Paradox Rift',
    paf: 'Paldean Fates', tef: 'Temporal Forces', twm: 'Twilight Masquerade', sfa: 'Shrouded Fable', scr: 'Stellar Crown',
    ssp: 'Surging Sparks', pre: 'Prismatic Evolutions', jtg: 'Journey Together', dri: 'Destined Rivals', blk: 'Black Bolt',
    wht: 'White Flare', meg: 'Mega Evolution', pfl: 'Phantasmal Flames', asc: 'Ascended Heroes', por: 'Perfect Order',
    crz: 'Crown Zenith', sit: 'Silver Tempest', lor: 'Lost Origin', pgo: 'Pokemon GO', asr: 'Astral Radiance', brs: 'Brilliant Stars',
    fst: 'Fusion Strike', cel: 'Celebrations', evs: 'Evolving Skies', cre: 'Chilling Reign', bst: 'Battle Styles', shf: 'Shining Fates',
    viv: 'Vivid Voltage', cpa: "Champion's Path", daa: 'Darkness Ablaze', rcl: 'Rebel Clash', ssh: 'Sword & Shield Base Set',
  };
  let codesMemo = null;
  async function setCodes() {
    await ready();
    if (codesMemo) return codesMemo;
    const m = new Map();
    const add = (code, gid) => { const k = norm(code); if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(gid); };
    const afterColon = n => (n.includes(': ') ? n.split(': ').slice(1).join(': ') : n).toLowerCase();
    for (const s of index.sets) {
      if (s.abbreviation) add(s.abbreviation, s.group_id);
      if (s.language === 'EN') for (const [code, name] of Object.entries(PRINTED)) if (afterColon(s.name) === name.toLowerCase()) add(code, s.group_id);
    }
    return (codesMemo = m);
  }
  // Más nuevos primero, por fecha de lanzamiento. TCGplayer a veces le pone una fecha reciente a sets antiguos
  // (kits, promos de 2004…): si el set es antiguo en TCGplayer (número bajo) y dice 2025 o después, no se le cree.
  const pubOf = gid => { const d = String(setById.get(gid)?.published_on || ''); return gid < 20000 && d >= '2025' ? '' : d; };
  const newestFirst = (a, b) => pubOf(b[1]).localeCompare(pubOf(a[1])) || b[1] - a[1];
  const setText = new Map(); // nombre del set (para buscar "charizard 151" o "pikachu prismatic")
  const setNameOf = gid => { if (!setText.has(gid)) { const st = setById.get(gid); setText.set(gid, st ? norm(st.name) + ' ' + norm(st.name_es) : ''); } return setText.get(gid); };

  const withSet = p => {
    if (!p) return p;
    const s = setById.get(p.group_id);
    return { ...p, set: s ? { name: s.name, name_es: s.name_es, language: s.language, abbreviation: s.abbreviation, published_on: s.published_on, dex: s.dex } : undefined };
  };

  return {
    ready,
    ensureGroups,
    withSet,
    product: pid => withSet(byId.get(pid)),
    groupOf: pid => byId.get(pid)?.group_id,
    groupProducts: gid => byGroup.get(gid) || [],
    async getFx() { await ready(); return index.fx; },
    async asOf() { await ready(); return index.asOf; },
    async listSets() { await ready(); return index.sets; },
    async getSetProducts(gid) { await ensureGroups([gid]); return byGroup.get(gid) || []; },
    // Busca en inglés y en español (r = [producto, grupo, nombre, número, nombre en español])
    // kind = 'sealed' busca solo productos sellados (los que no tienen número de carta)
    // También entiende el código del set y el número: "POR 098", "doublade 098/088", "ME03 98"
    async searchProducts(q, kind) {
      const words = norm(q).trim().split(/\s+/).filter(Boolean);
      if (!words.length) return [];
      const codes = await setCodes();
      const numOf = x => parseInt(String(x || '').replace(/^[^0-9]*/, ''), 10);
      // Cada palabra es una condición; "exact" = calzó por código de set o por número (va primero)
      const tests = words.map(w => {
        const slash = w.match(/^(\d{1,3})\/(\d{1,3})$/);
        if (slash) return r => (r[3] && numOf(r[3].split('/')[0]) === +slash[1] && numOf(r[3].split('/')[1]) === +slash[2] ? 2 : 0);
        const name = r => (norm(r[2]) + ' ' + norm(r[4])).includes(w);
        const inSet = r => setNameOf(r[1]).includes(w);
        if (/^\d{1,3}$/.test(w)) return r => (r[3] && numOf(r[3].split('/')[0]) === +w ? 2 : name(r) || inSet(r) ? 1 : 0); // "151" puede ser el número, el nombre o el set
        const g = codes.get(w);
        // Una sola palabra ("mew") se busca primero como nombre; con más palabras ("POR 098") el código del set pesa más
        const codeScore = words.length > 1 ? 2 : 0.5;
        return r => (name(r) ? (g?.has(r[1]) ? 2 : 1.5) : g?.has(r[1]) ? codeScore : inSet(r) ? 1 : 0);
      });
      const scored = [];
      for (const r of await searchIndex()) {
        if (kind === 'sealed' && r[3]) continue;
        let sc = 0, ok = true;
        for (const t of tests) { const v = t(r); if (!v) { ok = false; break; } sc += v; }
        if (ok) scored.push([sc, r]);
      }
      const hits = scored.sort((a, b) => b[0] - a[0] || newestFirst(a[1], b[1])).slice(0, 60).map(x => x[1]);
      await ensureGroups(hits.map(r => r[1]));
      return hits.map(r => withSet(byId.get(r[0]))).filter(p => p && (!kind || p.kind === kind));
    },
    // Producto por su número de TCGplayer (para importar CSV)
    async findProduct(pid) {
      const r = (await searchIndex()).find(x => x[0] === Number(pid));
      if (!r) return null;
      await ensureGroups([r[1]]);
      return withSet(byId.get(r[0]));
    },
    // Cartas con ese número impreso (ej. 25 y total 131 → "025/131"), opcionalmente dentro de un set
    async findByNumber(n, total, groupId) {
      const num = x => parseInt(String(x).replace(/^[^0-9]*/, ''), 10);
      const hits = (await searchIndex()).filter(r => r[3] && num(r[3].split('/')[0]) === n
        && (!groupId || r[1] === groupId)
        && (!total || (/\/[A-Za-z]*(\d+)$/.test(r[3]) && num(r[3].split('/')[1]) === total))).sort(newestFirst).slice(0, 80);
      await ensureGroups(hits.map(r => r[1]));
      return hits.map(r => byId.get(r[0])).filter(p => p && p.kind === 'card').map(withSet);
    },
  };
}
