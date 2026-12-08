// Almacenamiento en el celular (IndexedDB): catálogo y colección para abrir al instante y funcionar sin señal.
// Si el dispositivo no lo permite, todo sigue funcionando (solo que sin caché).
const DB = 'goodpull-binder';
const STORE = 'kv';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('sin IndexedDB'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch(e => { dbp = null; throw e; });
  return dbp;
}

function tx(mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export const idbGet = key => tx('readonly', s => s.get(key)).catch(() => undefined);
export const idbSet = (key, value) => tx('readwrite', s => s.put(value, key)).catch(() => undefined);
export const idbDel = key => tx('readwrite', s => s.delete(key)).catch(() => undefined);
export async function idbDelPrefix(prefix) {
  try {
    const keys = await tx('readonly', s => s.getAllKeys());
    await Promise.all((keys || []).filter(k => String(k).startsWith(prefix)).map(idbDel));
  } catch { /* nada que borrar */ }
}
