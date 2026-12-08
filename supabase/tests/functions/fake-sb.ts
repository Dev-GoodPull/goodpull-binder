// Supabase simulado en memoria (solo para las pruebas de las funciones)
// deno-lint-ignore-file no-explicit-any
export const DB: any = { announcements: [], app_settings: [{ key: 'drop_push_per_week', value: 3 }], profiles: [], push_tokens: [
  { token: 'tok-ios-0000000000000000000000', platform: 'ios', user_id: 'u1' },
  { token: 'tok-android-00000000000000000000', platform: 'android', user_id: 'u2' },
  { token: 'dead-token-000000000000000000000', platform: 'android', user_id: 'u3' }] };
export const CALLS: any[] = [];
const delay = () => new Promise(r => setTimeout(r, 5));
function q(table: string) {
  let op: any = null; let payload: any = null; let selecting = false; const filters: any[] = [];
  const sel = (x: any) => filters.every(f => f(x));
  const api: any = {
    select() { selecting = true; return api; },
    eq(c: string, v: any) { filters.push((r: any) => r[c] === v); return api; },
    is(c: string, v: any) { filters.push((r: any) => (r[c] ?? null) === v); return api; },
    in(c: string, vs: any[]) { filters.push((r: any) => vs.includes(r[c])); return api; },
    insert(p: any) { op = 'insert'; payload = p; return api; }, update(p: any) { op = 'update'; payload = p; return api; },
    delete() { op = 'delete'; return api; },
    async maybeSingle() { await delay(); const r = DB[table].filter(sel); return { data: r[0] ?? null }; },
    async single() {
      await delay();
      if (op === 'insert') {
        if (table === 'announcements' && DB.announcements.some((a: any) => a.external_id === payload.external_id)) return { data: null, error: { message: 'duplicate key value violates unique constraint' } };
        const row = { id: crypto.randomUUID(), push_sent_at: null, created_at: new Date().toISOString(), ...payload }; DB[table].push(row); return { data: row };
      }
      return { data: null };
    },
    then(res: any, rej: any) {
      let data: any = null;
      if (op === 'update') { const rows = DB[table].filter(sel); rows.forEach((r: any) => Object.assign(r, payload)); if (selecting) data = rows.map((r: any) => ({ id: r.id })); }
      if (op === 'delete') DB[table] = DB[table].filter((r: any) => !sel(r));
      return Promise.resolve({ data, error: null }).then(res, rej);
    },
  };
  return api;
}
export function createClient() {
  return {
    from: q,
    rpc(name: string, args: any) {
      CALLS.push([name, args]);
      let rows: any = null;
      if (name === 'drops_sent_last_week') rows = DB.announcements.filter((a: any) => a.push_sent_at).length;
      if (name === 'push_targets') rows = args.uids ? DB.push_tokens.filter((t: any) => args.uids.includes(t.user_id)) : DB.push_tokens;
      if (name === 'set_plan') { const p = DB.profiles.find((x: any) => x.id === args.uid); if (p) p.plan = args.new_plan; }
      let range: [number, number] | null = null;
      const out: any = {
        range(a: number, b: number) { range = [a, b]; return out; },
        then(res: any, rej: any) {
          let data = rows;
          if (Array.isArray(rows)) data = rows.slice(range ? range[0] : 0, range ? range[1] + 1 : 1000); // como Supabase: máx. 1.000 filas
          return Promise.resolve({ data, error: null }).then(res, rej);
        },
      };
      return out;
    },
  };
}
