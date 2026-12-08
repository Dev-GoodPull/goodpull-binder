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
  const newestFirst = (a, b) => String(setById.get(b[1])?.published_on).localeCompare(String(setById.get(a[1])?.published_on));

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
    async searchProducts(q, kind) {
      const words = norm(q).trim().split(/\s+/).filter(Boolean);
      if (!words.length) return [];
      const has = r => { const t = norm(r[2]) + ' ' + norm(r[4]); return words.every(w => t.includes(w)); };
      const hits = (await searchIndex()).filter(r => (kind !== 'sealed' || !r[3]) && has(r))
        .sort(newestFirst).slice(0, 60);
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
