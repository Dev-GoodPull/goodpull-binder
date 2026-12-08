// Prueba del aviso de pagos: transferencia de una compra entre cuentas
import { DB } from './fake-sb.ts';
const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222';
DB.profiles = [{ id: A, plan: 'pro' }, { id: B, plan: 'free' }];
Deno.env.set('SUPABASE_URL', 'https://x.supabase.co'); Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service');
Deno.env.set('REVENUECAT_WEBHOOK_SECRET', 'clave-webhook'); Deno.env.set('REVENUECAT_SECRET_API_KEY', 'sk_test');
const future = new Date(Date.now() + 30 * 864e5).toISOString();
// En RevenueCat la compra ahora es de B (A ya no la tiene)
globalThis.fetch = (async (url: string) => {
  const id = decodeURIComponent(url.split('/subscribers/')[1] || '');
  const ent = id === B ? { pro: { expires_date: future } } : {};
  return new Response(JSON.stringify({ subscriber: { entitlements: ent } }));
}) as any;
let handler: any; (Deno as any).serve = (h: any) => { handler = h; };
await import('../../functions/revenuecat-webhook/index.ts');
const call = (event: any, auth = 'Bearer clave-webhook') => handler(new Request('http://x', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify({ event }) })).then((r: Response) => r.status);
const ok = (name: string, cond: boolean) => console.log((cond ? 'OK: ' : 'FALLA: ') + name);
ok('Aviso de pagos sin clave: 401', (await call({ type: 'INITIAL_PURCHASE', app_user_id: A }, 'Bearer otra')) === 401);
const st = await call({ type: 'TRANSFER', transferred_from: [A], transferred_to: [B] });
ok('Transferencia: la cuenta nueva queda Pro', st === 200 && DB.profiles.find((p: any) => p.id === B).plan === 'pro');
ok('Transferencia: la cuenta anterior deja de ser Pro', DB.profiles.find((p: any) => p.id === A).plan === 'free');
