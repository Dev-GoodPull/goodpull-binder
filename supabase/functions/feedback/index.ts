// Sugerencias y reportes de problemas desde la app (Cuenta → Ayuda). Se guardan en la tabla feedback
// y te llegan al momento por Telegram. La llama la app con la sesión del usuario (nunca con la service key).
//
// Deploy:   supabase functions deploy feedback        (con verificación de sesión: NO usar --no-verify-jwt)
// Secretos: TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID (los mismos del resumen diario)
// Cuerpo:   { kind: 'sugerencia' | 'problema', message, contact?, platform?, app_version? }
import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, telegram } from '../_shared/util.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const withCors = (r: Response) => { for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v); return r; };
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max) : '');

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));
  if (req.method !== 'POST') return withCors(json({ error: 'Método no permitido' }, 405));
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer \S+/.test(auth)) return withCors(json({ error: 'No autorizado' }, 401));

  const body = await req.json().catch(() => null);
  const kind = body?.kind === 'problema' ? 'problema' : 'sugerencia';
  const message = clean(body?.message, 1000);
  const contact = clean(body?.contact, 120);
  const platform = ['ios', 'android', 'web'].includes(body?.platform) ? body.platform : 'web';
  const app_version = clean(body?.app_version, 40);
  if (message.length < 3) return withCors(json({ error: 'Escribe tu mensaje' }, 400));

  // Con la sesión del usuario: las reglas de la base (RLS) deciden, y el límite de 5 por hora corta el spam
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data, error } = await db.from('feedback').insert({ kind, message, contact: contact || null, platform, app_version: app_version || null }).select('id').single();
  if (error) return withCors(json({ error: /JWT|auth/i.test(error.message) ? 'No autorizado' : 'No se pudo guardar' }, /JWT|auth/i.test(error.message) ? 401 : 400));
  if (!data) return withCors(json({ ok: true, limited: true })); // pasó el límite por hora: se ignora sin avisar

  await telegram(`📱 Binder · ${kind === 'problema' ? '🐞 Problema reportado' : '💡 Sugerencia'} · ${platform}${app_version ? ' · v' + app_version : ''}\n\n${message}${contact ? `\n\nResponder a: ${contact}` : ''}`);
  return withCors(json({ ok: true }));
});
