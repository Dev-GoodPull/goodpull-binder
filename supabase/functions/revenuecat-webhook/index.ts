// Recibe los avisos de RevenueCat (App Store, Google Play y web) y activa o quita el plan Pro.
//
// Seguridad:
//  1. Solo acepta avisos con la clave secreta compartida (comparación en tiempo constante).
//  2. No confía en el contenido del aviso: consulta a RevenueCat el estado REAL de la suscripción
//     del usuario (API con clave secreta) y guarda eso. Así un aviso falso, repetido o que llega
//     desordenado no puede dar ni quitar Pro por error.
//
// Deploy:   supabase functions deploy revenuecat-webhook --no-verify-jwt
// Secretos: supabase secrets set REVENUECAT_WEBHOOK_SECRET=una-clave-larga-y-aleatoria
//           supabase secrets set REVENUECAT_SECRET_API_KEY=sk_...   (RevenueCat → API keys → Secret)
//           supabase secrets set REVENUECAT_ENTITLEMENT=pro          (opcional, por defecto "pro")
// En RevenueCat → Integrations → Webhooks: URL de esta función y en "Authorization header":
//           Bearer una-clave-larga-y-aleatoria
//           TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID (opcionales): te avisa cada nueva suscripción o baja
import { createClient } from 'npm:@supabase/supabase-js@2';
import { safeEqual, telegram } from '../_shared/util.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const SECRET = Deno.env.get('REVENUECAT_WEBHOOK_SECRET') ?? '';
const RC_KEY = Deno.env.get('REVENUECAT_SECRET_API_KEY') ?? '';
const ENTITLEMENT = Deno.env.get('REVENUECAT_ENTITLEMENT') ?? 'pro';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Estado real en RevenueCat: fecha de vencimiento del entitlement (null = no activo)
async function realExpiration(appUserId: string): Promise<{ active: boolean; until: string | null }> {
  const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: { Authorization: `Bearer ${RC_KEY}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`RevenueCat respondió ${res.status}`);
  const body = await res.json();
  const ent = body?.subscriber?.entitlements?.[ENTITLEMENT];
  if (!ent) return { active: false, until: null };
  const exp: string | null = ent.expires_date ?? null; // null = de por vida
  const active = exp === null || new Date(exp).getTime() > Date.now();
  return { active, until: exp };
}

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('Método no permitido', { status: 405 });
  if (!SECRET || !RC_KEY) return new Response('Función sin configurar', { status: 500 });
  if (!safeEqual(req.headers.get('Authorization') ?? '', `Bearer ${SECRET}`)) return new Response('No autorizado', { status: 401 });

  const payload = await req.json().catch(() => null);
  const event = payload?.event;
  if (!event) return new Response('Sin evento', { status: 400 });

  // El id de usuario de la app es el id de Supabase (la app lo entrega al configurar RevenueCat).
  // En una TRANSFERENCIA (la compra pasa de una cuenta a otra) hay que revisar ambas cuentas.
  const raw: string[] = event.type === 'TRANSFER'
    ? [...(event.transferred_from ?? []), ...(event.transferred_to ?? [])]
    : [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? [])];
  const userIds = [...new Set(raw.filter(x => typeof x === 'string' && uuid.test(x)))];
  if (!userIds.length) return new Response('Evento sin usuario de la app, ignorado', { status: 200 });
  if (event.type !== 'TRANSFER') userIds.splice(1); // un solo usuario por evento normal

  try {
    for (const userId of userIds) {
      const { active, until } = await realExpiration(userId);
      const { data: before } = await db.from('profiles').select('plan').eq('id', userId).maybeSingle();
      const { error } = await db.rpc('set_plan', { uid: userId, new_plan: active ? 'pro' : 'free', until: active ? until : null });
      if (error) throw error;
      if (before && before.plan !== (active ? 'pro' : 'free')) {
        await telegram(active ? `📱 Binder · ⭐ Nueva suscripción Pro (${event.type ?? 'compra'}, ${event.store ?? 'tienda'})` : `📱 Binder · ↩️ Un usuario dejó Pro (${event.type ?? 'vencimiento'})`);
      }
    }
    return new Response('ok', { status: 200 });
  } catch (e) {
    // 500 hace que RevenueCat reintente el aviso más tarde
    console.error('webhook', event.type, userIds, e);
    return new Response('Error temporal', { status: 500 });
  }
});
