// Lista COMPLETA de celulares a notificar (Supabase entrega máximo 1.000 filas por consulta: se pide por páginas)
import type { PushTarget } from './fcm.ts';

// deno-lint-ignore no-explicit-any
export async function fetchTargets(db: any, audience: string, uids?: string[]) {
  const out: (PushTarget & { user_id: string })[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.rpc('push_targets', uids ? { audience, uids } : { audience }).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
