// Prueba de sugerencias y reportes (Cuenta → Ayuda): se guardan y llegan por Telegram
import { DB } from './fake-sb.ts';
DB.feedback = [];
Deno.env.set('SUPABASE_URL', 'https://x.supabase.co'); Deno.env.set('SUPABASE_ANON_KEY', 'anon');
Deno.env.set('TELEGRAM_BOT_TOKEN', 'bot'); Deno.env.set('TELEGRAM_CHAT_ID', '123');
const sent: any[] = [];
globalThis.fetch = (async (_url: string, init: any) => { sent.push(JSON.parse(init.body)); return new Response('{}'); }) as any;
let handler: any; (Deno as any).serve = (h: any) => { handler = h; };
await import('../../functions/feedback/index.ts');
const call = (body: any, auth = 'Bearer token-usuario', method = 'POST') =>
  handler(new Request('http://x', { method, headers: auth ? { Authorization: auth } : {}, body: method === 'POST' ? JSON.stringify(body) : undefined }));
const ok = (name: string, cond: boolean) => console.log((cond ? 'OK: ' : 'FALLA: ') + name);

const pre = await call(null, '', 'OPTIONS');
ok('Sugerencias: responde a la consulta previa del navegador (CORS)', pre.status === 204 && pre.headers.get('Access-Control-Allow-Origin') === '*');
ok('Sugerencias sin sesión: 401', (await call({ message: 'hola hola' }, '')).status === 401);
ok('Sugerencias: mensaje vacío se rechaza', (await call({ message: '  ' })).status === 400 && sent.length === 0);
const r = await call({ kind: 'problema', message: 'La app se cierra al abrir un set\u0000', contact: 'yo@correo.cl', platform: 'ios', app_version: '0.2.0' });
ok('Reporte de problema: se guarda', r.status === 200 && DB.feedback.length === 1 && DB.feedback[0].kind === 'problema');
ok('Reporte de problema: llega por Telegram con el mensaje y el contacto', sent.length === 1 && sent[0].text.includes('se cierra') && sent[0].text.includes('yo@correo.cl'));
ok('Reporte: quita caracteres de control', !DB.feedback[0].message.includes('\u0000'));
await call({ kind: 'otra-cosa', message: 'Agreguen modo oscuro', platform: 'consola' });
ok('Tipo y plataforma desconocidos quedan como sugerencia / web', DB.feedback[1].kind === 'sugerencia' && DB.feedback[1].platform === 'web');
await call({ message: 'x'.repeat(5000) });
ok('Mensaje muy largo se recorta a 1.000 caracteres', DB.feedback[2].message.length === 1000);
