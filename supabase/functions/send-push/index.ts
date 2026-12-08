// Envía las alertas de precio como notificación push. La llama SOLO el actualizador diario,
// con la service key (nadie más puede usarla).
//
// Deploy:   supabase functions deploy send-push --no-verify-jwt
// Secretos: FCM_SERVICE_ACCOUNT (ver _shared/fcm.ts)
// Cuerpo:   { messages: [{ user_id, kind: 'price_alert', title, body, data }] }
import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendToTargets, type PushTarget } from '../_shared/fcm.ts';
import { safeEqual, json } from '../_shared/util.ts';
import { fetchTargets } from '../_shared/targets.ts';

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Msg = { user_id: string; kind?: string; title: string; body: string; data?: Record<string, string> };

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  if (!safeEqual(req.headers.get('Authorization') ?? '', `Bearer ${SERVICE_KEY}`)) return json({ error: 'No autorizado' }, 401);

  const payload = await req.json().catch(() => null);
  const messages: Msg[] = (payload?.messages ?? []).filter((m: Msg) =>
    m && uuid.test(m.user_id) && typeof m.title === 'string' && typeof m.body === 'string').slice(0, 10000);
  if (!messages.length) return json({ sent: 0 });

  const byUser = new Map(messages.map(m => [m.user_id, m]));
  let targets;
  try { targets = await fetchTargets(db, 'price_alert', [...byUser.keys()]); } catch (e) { return json({ error: String(e) }, 500); }

  const result = await sendToTargets(targets, t => {
    const m = byUser.get((t as PushTarget & { user_id: string }).user_id)!;
    return { title: m.title, body: m.body, data: { screen: 'novedades', ...(m.data ?? {}) } };
  });
  if (result.invalid.length) await db.from('push_tokens').delete().in('token', result.invalid);
  return json(result);
});
