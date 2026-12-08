// Envío de notificaciones push con Firebase Cloud Messaging (API v1).
// Sirve para iPhone y Android (en iPhone, Firebase entrega a través de Apple con tu clave APNs).
//
// Secreto requerido en Supabase:  FCM_SERVICE_ACCOUNT = contenido completo del JSON de la cuenta de servicio
// (Firebase → Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada).

type ServiceAccount = { project_id: string; client_email: string; private_key: string };
export type PushTarget = { token: string; platform: 'ios' | 'android' };
export type PushMessage = { title: string; body: string; data?: Record<string, string> };

let cached: { token: string; exp: number } | null = null;

function account(): ServiceAccount | null {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT');
  if (!raw) return null;
  try {
    const j = JSON.parse(raw);
    return j.project_id && j.client_email && j.private_key ? j : null;
  } catch { return null; }
}

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

// Token de acceso de Google (dura 1 hora; se reutiliza mientras sirva)
async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp > now + 60) return cached.token;
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${b64url(sig)}` }),
  });
  if (!res.ok) throw new Error(`Google OAuth ${res.status}`);
  const j = await res.json();
  cached = { token: j.access_token, exp: now + (j.expires_in ?? 3600) };
  return cached.token;
}

// ¿El token ya no sirve (app desinstalada o token inválido)? Se lee el código de error de Firebase.
async function isDeadToken(res: Response) {
  if (res.status === 404) return true;
  const body = await res.json().catch(() => null);
  const codes = (body?.error?.details ?? []).map((d: { errorCode?: string }) => d.errorCode);
  if (codes.includes('UNREGISTERED')) return true;
  return body?.error?.status === 'INVALID_ARGUMENT' && /token/i.test(String(body?.error?.message ?? ''));
}

export const pushConfigured = () => account() !== null;

/**
 * Envía un mensaje a varios celulares. Devuelve cuántos salieron y qué tokens ya no sirven
 * (app desinstalada) para borrarlos.
 */
export async function sendToTargets(targets: PushTarget[], msg: (t: PushTarget) => PushMessage) {
  const sa = account();
  if (!sa) return { sent: 0, failed: 0, invalid: [] as string[], configured: false };
  const auth = await accessToken(sa);
  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  let sent = 0, failed = 0;
  const invalid: string[] = [];
  for (let i = 0; i < targets.length; i += 50) {
    await Promise.all(targets.slice(i, i + 50).map(async t => {
      const m = msg(t);
      const data = Object.fromEntries(Object.entries(m.data ?? {}).map(([k, v]) => [k, String(v)]));
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: t.token,
            notification: { title: m.title.slice(0, 120), body: m.body.slice(0, 300) },
            data,
            android: { priority: 'high', notification: { channel_id: 'novedades', color: '#FF5A1F' } },
            apns: { payload: { aps: { sound: 'default' } } },
          },
        }),
      }).catch(() => null);
      if (res?.ok) { sent++; return; }
      failed++;
      if (res && await isDeadToken(res)) invalid.push(t.token);
    }));
  }
  return { sent, failed, invalid, configured: true };
}
