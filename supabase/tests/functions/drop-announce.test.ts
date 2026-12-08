// Prueba del aviso automático de drops (sin internet: simula Supabase, Google, Firebase y Telegram)
import { DB } from './fake-sb.ts';
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pk = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
const pem = '-----BEGIN PRIVATE KEY-----\n' + btoa(String.fromCharCode(...pk)).match(/.{1,64}/g)!.join('\n') + '\n-----END PRIVATE KEY-----\n';
Deno.env.set('SUPABASE_URL', 'https://x.supabase.co'); Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service');
Deno.env.set('DROP_WEBHOOK_SECRET', 'secreto-largo-de-prueba-1234567890');
Deno.env.set('FCM_SERVICE_ACCOUNT', JSON.stringify({ project_id: 'goodpull', client_email: 'x@goodpull.iam.gserviceaccount.com', private_key: pem }));
Deno.env.set('TELEGRAM_BOT_TOKEN', 't'); Deno.env.set('TELEGRAM_CHAT_ID', '1');
const sent: any[] = [], tg: string[] = []; let jwtValid = false;
const dec = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
globalThis.fetch = (async (url: string, init: any) => {
  if (url.includes('oauth2')) {
    const [h, c, s] = new URLSearchParams(init.body).get('assertion')!.split('.');
    jwtValid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', kp.publicKey, dec(s), new TextEncoder().encode(h + '.' + c));
    return new Response(JSON.stringify({ access_token: 'AT', expires_in: 3600 }));
  }
  if (url.includes('fcm.googleapis')) { const m = JSON.parse(init.body).message; sent.push(m); return m.token.startsWith('dead') ? new Response('{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}', { status: 404 }) : new Response('{}'); }
  if (url.includes('telegram')) { tg.push(JSON.parse(init.body).text); return new Response('{}'); }
  throw new Error('fetch inesperado ' + url);
}) as any;
let handler: any; (Deno as any).serve = (h: any) => { handler = h; };
await import('../../functions/drop-announce/index.ts');
const call = (body: any, auth = 'Bearer secreto-largo-de-prueba-1234567890') => handler(new Request('http://x', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify(body) })).then(async (r: Response) => [r.status, await r.json()]);
const ok = (name: string, cond: boolean) => console.log((cond ? 'OK: ' : 'FALLA: ') + name);
let [st] = await call({ id: 'd1', title: 'Drop #001' }, 'Bearer otra'); ok('Sin clave correcta: 401', st === 401);
let [st2, r2] = await call({ id: 'd1', title: 'Drop #001 Llamarada', url: 'https://goodpull.cl/drops/001' });
ok('Aviso enviado (2 celulares válidos)', st2 === 200 && r2.sent === 2);
ok('Firma de Google válida (JWT RS256)', jwtValid);
const ios = sent.find(m => m.token.startsWith('tok-ios')), and = sent.find(m => m.token.startsWith('tok-android'));
ok('iPhone: sin link de compra', ios && !('url' in ios.data) && ios.data.screen === 'novedades');
ok('Android: con link a la web', and && and.data.url === 'https://goodpull.cl/drops/001');
ok('Texto: "¡Nuevo drop GoodPull disponible!"', ios.notification.title === '¡Nuevo drop GoodPull disponible!' && ios.notification.body.startsWith('Drop #001 Llamarada'));
ok('Celular desinstalado: token borrado', !DB.push_tokens.some((t: any) => t.token.startsWith('dead')));
ok('En Novedades se ve el nombre del drop', DB.announcements[0].title === 'Drop #001 Llamarada');
ok('Novedad guardada y marcada como enviada', DB.announcements.length === 1 && !!DB.announcements[0].push_sent_at);
sent.length = 0; let [, r3] = await call({ id: 'd1', title: 'Drop #001 Llamarada' });
ok('Mismo drop otra vez: no se repite', r3.duplicate === true && sent.length === 0);
await call({ id: 'd2', title: 'Drop #002' }); await call({ id: 'd3', title: 'Drop #003' });
sent.length = 0; let [, r4] = await call({ id: 'd4', title: 'Drop #004' });
ok('Cuarto drop de la semana: en Novedades, sin notificación', r4.pushed === false && sent.length === 0 && DB.announcements.length === 4);
let [st5] = await call({ id: 'x', title: 'Malo', url: 'javascript:alert(1)' }); ok('Link peligroso se descarta', st5 === 200 && DB.announcements.at(-1).url === null);
let [st6] = await call({ title: 'Sin id' }); ok('Datos incompletos: 400', st6 === 400);
ok('Te avisa por Telegram', tg.some(t => t.includes('Drop #001')) && tg.some(t => t.includes('sin notificación')));

// Más de 1.000 celulares: deben recibir todos (Supabase entrega de a 1.000 filas)
DB.announcements.length = 0; sent.length = 0;
DB.push_tokens = Array.from({ length: 2500 }, (_, i) => ({ token: `tok-${i}-00000000000000000000000`, platform: 'android', user_id: 'u' + i }));
let [, r7] = await call({ id: 'big', title: 'Drop masivo' });
ok('2.500 celulares: llegan los 2.500', r7.sent === 2500 && sent.length === 2500);
// Dos llamadas simultáneas del mismo drop: se envía una sola vez
DB.push_tokens = DB.push_tokens.slice(0, 3); DB.announcements.length = 0; sent.length = 0;
await Promise.all([call({ id: 'doble', title: 'Drop doble' }), call({ id: 'doble', title: 'Drop doble' })]);
ok('Dos avisos simultáneos del mismo drop: un solo envío', sent.length === 3);
// Sin Firebase configurado: queda en Novedades y no gasta el cupo semanal
Deno.env.delete('FCM_SERVICE_ACCOUNT'); DB.announcements.length = 0;
let [, r8] = await call({ id: 'sinfcm', title: 'Drop sin Firebase' });
ok('Sin Firebase: queda en Novedades sin gastar el cupo', r8.pushed === false && DB.announcements.length === 1 && !DB.announcements[0].push_sent_at);
