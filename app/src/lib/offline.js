// Cambios sin señal: si agregas o quitas cartas sin conexión (ej. en una feria), se guardan en el celular
// y se envían solos cuando vuelve la señal. Solo para la colección (lo que más se usa en terreno).
import { idbGet, idbSet } from './idb.js';

export const isNetworkError = e => /failed to fetch|network|load failed|fetch|offline|sin conexión/i.test(String(e?.message || e));
export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
export const tmpId = () => 'tmp-' + (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

const key = uid => `queue:${uid}`;
export const readQueue = async uid => (uid ? (await idbGet(key(uid))) || [] : []);
export async function enqueue(uid, op) {
  const q = await readQueue(uid);
  q.push({ ...op, at: Date.now() });
  await idbSet(key(uid), q);
  return q.length;
}

// Envía la cola en orden. Devuelve cuántos cambios se sincronizaron (los que fallan por red quedan para después).
export async function flushQueue(uid, backend) {
  let q = await readQueue(uid);
  if (!q.length) return 0;
  const map = new Map(); // id temporal → id real
  let done = 0;
  while (q.length) {
    const op = q[0];
    try {
      if (op.op === 'save') {
        const id = map.get(op.item.id) || op.item.id;
        const saved = await backend.saveItem({ ...op.item, id });
        if (String(op.item.id).startsWith('tmp-')) map.set(op.item.id, saved.id);
      } else if (op.op === 'delete') {
        const id = map.get(op.id) || op.id;
        if (!String(id).startsWith('tmp-')) await backend.deleteItem(id);
      }
      done++;
    } catch (e) {
      if (isNetworkError(e)) break; // sigue sin señal: se reintenta después
      // un cambio inválido (ej. la carta ya no existe) no debe bloquear los demás
    }
    q = q.slice(1);
    // las operaciones siguientes deben usar el id real
    q = q.map(o => (o.op === 'save' && map.has(o.item.id) ? { ...o, item: { ...o.item, id: map.get(o.item.id) } }
      : o.op === 'delete' && map.has(o.id) ? { ...o, id: map.get(o.id) } : o));
    await idbSet(key(uid), q);
  }
  return done;
}
