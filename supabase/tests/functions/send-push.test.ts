// Prueba de las alertas de precio por notificación (sin internet: simula Supabase y Firebase)
import { DB } from './fake-sb.ts';
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pk = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
const pem = '-----BEGIN PRIVATE KEY-----\n' + btoa(String.fromCharCode(...pk)) + '\n-----END PRIVATE KEY-----\n';
Deno.env.set('SUPABASE_URL', 'https://x.supabase.co'); Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
Deno.env.set('FCM_SERVICE_ACCOUNT', JSON.stringify({ project_id: 'goodpull', client_email: 'x@y.iam.gserviceaccount.com', private_key: pem }));
const sent: any[] = [];
globalThis.fetch = (async (url: string, init: any) => {
  if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'AT', expires_in: 3600 }));
  if (url.includes('fcm.googleapis')) { sent.push(JSON.parse(init.body).message); return new Response('{}'); }
  throw new Error('fetch inesperado ' + url);
}) as any;
let handler: any; (Deno as any).serve = (h: any) => { handler = h; };
await import('../../functions/send-push/index.ts');
const call = (body: any, auth = 'Bearer service-key') => handler(new Request('http://x', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify(body) })).then(async (r: Response) => [r.status, await r.json()]);
const ok = (name: string, cond: boolean) => console.log((cond ? 'OK: ' : 'FALLA: ') + name);
DB.push_tokens = [{ token: 'tok-u1-000000000000000000000000', platform: 'ios', user_id: '11111111-1111-1111-1111-111111111111' }];
const [s1] = await call({ messages: [] }, 'Bearer anon-key'); ok('Solo el actualizador (service key) puede enviar', s1 === 401);
const [s2, r2] = await call({ messages: [{ user_id: '11111111-1111-1111-1111-111111111111', kind: 'price_alert', title: 'Umbreon ex llegó a tu precio', body: 'Ahora está en $1.000', data: { product_id: '610356' } }] });
ok('Alerta enviada', s2 === 200 && r2.sent === 1);
ok('Abre Novedades al tocarla', sent[0]?.data?.screen === 'novedades' && sent[0]?.data?.product_id === '610356');
const [, r3] = await call({ messages: [{ user_id: 'no-es-un-id', title: 'x', body: 'y' }] });
ok('Datos inválidos se ignoran', r3.sent === 0);
