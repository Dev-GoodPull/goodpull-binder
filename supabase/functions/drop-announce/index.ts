// Aviso automático de drops: la web de sobres lo llama cuando ABRE un drop.
// Crea la novedad en la app y envía la notificación a quienes activaron "Novedades de drops GoodPull".
//
// Reglas (pensadas para la revisión de Apple):
//  · Solo a usuarios que lo aceptaron (está apagado por defecto).
//  · Texto informativo, sin link de compra en iPhone (en Android puede llevar el link a la web).
//  · Máximo de avisos por semana (app_settings → drop_push_per_week, por defecto 3). Si se supera,
//    el drop igual aparece en Novedades, pero sin notificación.
//  · Si la web avisa dos veces el mismo drop, no se repite.
//
// Deploy:   supabase functions deploy drop-announce --no-verify-jwt
// Secretos: DROP_WEBHOOK_SECRET (clave larga y aleatoria; la misma va en la web de sobres)
//           FCM_SERVICE_ACCOUNT (ver _shared/fcm.ts)
//           DROP_PUSH_TITLE / DROP_PUSH_BODY (opcionales; {titulo} = nombre del drop)
//
// Llamada desde la web de sobres:
//   POST https://<proyecto>.supabase.co/functions/v1/drop-announce
//   Authorization: Bearer <DROP_WEBHOOK_SECRET>
//   { "id": "drop-001", "title": "Drop #001 Llamarada", "starts_at": "2026-10-09T23:00:00Z", "url": "https://goodpull.cl/drops/001" }
import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendToTargets, pushConfigured } from '../_shared/fcm.ts';
import { fetchTargets } from '../_shared/targets.ts';
import { safeEqual, json, telegram } from '../_shared/util.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const SECRET = Deno.env.get('DROP_WEBHOOK_SECRET') ?? '';
const TITLE = Deno.env.get('DROP_PUSH_TITLE') ?? '¡Nuevo drop GoodPull disponible!';
const BODY = Deno.env.get('DROP_PUSH_BODY') ?? '{titulo} ya está abierto. Revisa las novedades.';

const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  if (SECRET.length < 24) return json({ error: 'Función sin configurar (DROP_WEBHOOK_SECRET)' }, 500);
  if (!safeEqual(req.headers.get('Authorization') ?? '', `Bearer ${SECRET}`)) return json({ error: 'No autorizado' }, 401);

  const p = await req.json().catch(() => null);
  const externalId = clean(p?.id, 120);
  const name = clean(p?.title, 100);
  if (!externalId || !name) return json({ error: 'Faltan id y title' }, 400);
  let url: string | null = null;
  try { url = p?.url ? new URL(p.url).href : null; } catch { url = null; }
  if (url && !url.startsWith('https://')) url = null;
  const startsAt = p?.starts_at && !isNaN(Date.parse(p.starts_at)) ? new Date(p.starts_at).toISOString() : null;
  const title = TITLE.replace('{titulo}', name).slice(0, 120);
  const body = BODY.replace('{titulo}', name).slice(0, 300);

  // Guarda la novedad (o encuentra la existente si la web reintenta). En Novedades se ve el nombre del drop.
  const { data: existing } = await db.from('announcements').select('id, push_sent_at').eq('external_id', externalId).maybeSingle();
  let annId = existing?.id;
  if (existing?.push_sent_at) return json({ ok: true, duplicate: true });
  if (!annId) {
    const { data, error } = await db.from('announcements')
      .insert({ external_id: externalId, title: name, body, url, starts_at: startsAt }).select('id').single();
    if (error) {
      // Dos avisos simultáneos del mismo drop: el otro ya lo está procesando
      if (/duplicate|unique/i.test(error.message)) return json({ ok: true, duplicate: true });
      return json({ error: error.message }, 500);
    }
    annId = data.id;
  }

  // Sin Firebase configurado: queda en Novedades y no gasta el cupo semanal
  if (!pushConfigured()) {
    await telegram(`📱 Binder · 📣 Drop "${name}" publicado en Novedades. Las notificaciones aún no están configuradas (falta FCM_SERVICE_ACCOUNT).`);
    return json({ ok: true, pushed: false, reason: 'notificaciones sin configurar' });
  }

  // Máximo semanal
  const [{ data: sentWeek }, { data: maxWeek }] = await Promise.all([
    db.rpc('drops_sent_last_week'),
    db.from('app_settings').select('value').eq('key', 'drop_push_per_week').maybeSingle(),
  ]);
  const limit = maxWeek?.value ?? 3;
  if ((sentWeek ?? 0) >= limit) {
    await telegram(`📱 Binder · ℹ️ Drop "${name}" publicado en Novedades, sin notificación (ya van ${sentWeek} avisos esta semana; máximo ${limit}).`);
    return json({ ok: true, pushed: false, reason: 'máximo semanal alcanzado' });
  }

  // Reserva el envío ANTES de mandar: si llegan dos llamadas a la vez, solo una envía
  const { data: claimed } = await db.from('announcements').update({ push_sent_at: new Date().toISOString() })
    .eq('id', annId).is('push_sent_at', null).select('id');
  if (!claimed?.length) return json({ ok: true, duplicate: true });

  let targets;
  try { targets = await fetchTargets(db, 'drops'); } catch (e) {
    await db.from('announcements').update({ push_sent_at: null }).eq('id', annId); // se puede reintentar
    return json({ error: String(e) }, 500);
  }
  const result = await sendToTargets(targets, t => ({
    title, body,
    // iPhone: abre Novedades dentro de la app, sin link de compra. Android: puede llevar el link.
    data: (t.platform === 'android' && url ? { screen: 'novedades', url } : { screen: 'novedades' }) as Record<string, string>,
  }));
  if (result.invalid.length) await db.from('push_tokens').delete().in('token', result.invalid);
  await telegram(`📱 Binder · 📣 Aviso del drop "${name}" enviado a ${result.sent} celulares.`);
  return json({ ok: true, pushed: true, sent: result.sent, failed: result.failed, invalid: result.invalid.length });
});
