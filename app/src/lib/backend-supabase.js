// Backend real: Supabase (cuentas + datos de cada usuario). El catálogo y los precios se leen como ARCHIVOS
// publicados por el actualizador diario (ver catalog-source.js): la base de datos solo atiende datos personales.
import { createClient } from '@supabase/supabase-js';
import { createCatalogSource } from './catalog-source.js';
import { customProduct } from './catalog.js';
import { platform } from './payments.js';
import { loadPref } from './format.js';
import { version as APP_VERSION } from '../../package.json';
import { idbGet, idbSet, idbDelPrefix } from './idb.js';

function check({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

async function all(query) {
  // PostgREST entrega máximo 1000 filas por consulta: pagina hasta traer todo
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await query().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

const isNetworkError = e => /failed to fetch|network|load failed|fetch/i.test(String(e?.message || e));

export function createSupabaseBackend(url, key) {
  const sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  const catalogUrl = import.meta.env.VITE_CATALOG_URL || `${url.replace(/\/$/, '')}/storage/v1/object/public/catalog/`;
  const cat = createCatalogSource(catalogUrl);
  let uidCache = null;
  const userId = async () => uidCache || (uidCache = (await sb.auth.getSession()).data.session?.user?.id || null);

  // Lista de datos del usuario con copia en el celular (si no hay señal, devuelve la última copia)
  async function cachedList(name, fetcher) {
    const id = await userId();
    const k = `user:${id}:${name}`;
    try {
      const rows = await fetcher();
      idbSet(k, rows);
      return rows;
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      const saved = await idbGet(k);
      if (saved) return saved;
      throw e;
    }
  }

  // Agrega a cada fila su carta del catálogo (el catálogo se carga solo por las series necesarias)
  // Productos propios (sin catálogo) llevan custom_name; "h" es la mejor carta que salió al abrir un sellado
  async function hydrate(rows) {
    await cat.ensureGroups(rows.flatMap(r => [r.p?.group_id ?? r.group_id, r.h?.group_id]).filter(Boolean));
    return rows.map(({ p, h, ...r }) => ({
      ...r, group_id: p?.group_id ?? r.group_id,
      product: r.product_id ? cat.product(r.product_id) : customProduct(r),
      ...(r.hit_product_id !== undefined ? { hit: r.hit_product_id ? cat.product(r.hit_product_id) : null } : {}),
    })).filter(r => r.product);
  }
  const hydrateOne = async row => (await hydrate([row]))[0];
  const WITH_GROUP = '*, p:products(group_id)';
  // collection_items tiene dos enlaces a products (el producto y la mejor carta): se nombra cada uno
  const ITEM_COLS = '*, p:products!collection_items_product_id_fkey(group_id), h:products!collection_items_hit_product_id_fkey(group_id)';

  return {
    demo: false,
    ready: () => cat.ready(),

    // ---- Cuenta (los correos traen un código numérico (6 a 10 dígitos, según Supabase): no dependen de links ni de un dominio) ----
    async currentUser() { const { data } = await sb.auth.getSession(); uidCache = data.session?.user?.id || null; return data.session?.user ?? null; },
    onAuth(cb) {
      const { data } = sb.auth.onAuthStateChange((e, s) => { uidCache = s?.user?.id || null; cb(s?.user ?? null, e); });
      return () => data.subscription.unsubscribe();
    },
    async signIn(email, password, captchaToken) { check(await sb.auth.signInWithPassword({ email, password, options: captchaToken ? { captchaToken } : undefined })); },
    async signUp(email, password, captchaToken) {
      const r = check(await sb.auth.signUp({ email, password, options: captchaToken ? { captchaToken } : undefined }));
      return { needsCode: !r.session };
    },
    async verifyCode(email, token, type) {
      check(await sb.auth.verifyOtp({ email, token: String(token).trim(), type: type === 'recovery' ? 'recovery' : 'email' }));
    },
    async resendCode(email, type, captchaToken) {
      if (type === 'recovery') check(await sb.auth.resetPasswordForEmail(email, captchaToken ? { captchaToken } : undefined));
      else check(await sb.auth.resend({ type: 'signup', email, options: captchaToken ? { captchaToken } : undefined }));
    },
    async resetPassword(email, captchaToken) { check(await sb.auth.resetPasswordForEmail(email, captchaToken ? { captchaToken } : undefined)); },
    async updatePassword(password) { check(await sb.auth.updateUser({ password })); },
    async signOut() {
      const id = await userId();
      // Desvincula este celular de la cuenta: así no le llegan alertas de esta persona a quien use el celular después
      const tok = loadPref('gp-push-token', '');
      if (tok) { try { await sb.from('push_tokens').delete().eq('token', tok); } catch { /* sin señal: no impide salir */ } }
      await sb.auth.signOut();
      if (id) idbDelPrefix(`user:${id}:`);
    },
    async deleteAccount() { const id = await userId(); check(await sb.rpc('delete_my_account')); await sb.auth.signOut(); if (id) idbDelPrefix(`user:${id}:`); },

    // ---- Catálogo (archivos) ----
    getFx: () => cat.getFx(),
    listSets: () => cat.listSets(),
    getSetProducts: gid => cat.getSetProducts(gid),
    searchProducts: (q, kind) => cat.searchProducts(q, kind),
    findByNumber: (n, t, g) => cat.findByNumber(n, t, g),
    findProduct: pid => cat.findProduct(pid),
    lastPriceUpdate: () => cat.asOf(),

    // ---- Mi colección ----
    async listItems() { return hydrate(await cachedList('items', () => all(() => sb.from('collection_items').select(ITEM_COLS).order('created_at')))); },
    async saveItem(item) {
      const { product, hit, id, example, group_id, created_at, ...row } = item;
      row.updated_at = new Date().toISOString();
      const isNew = !id || String(id).startsWith('tmp-');
      const q = isNew ? sb.from('collection_items').insert(row) : sb.from('collection_items').update(row).eq('id', id);
      return hydrateOne(check(await q.select(ITEM_COLS).single()));
    },
    async deleteItem(id) { check(await sb.from('collection_items').delete().eq('id', id)); },
    async importItems(rows) {
      let n = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const part = rows.slice(i, i + 500).map(({ group_id, product, ...r }) => r);
        check(await sb.from('collection_items').insert(part));
        n += part.length;
      }
      return n;
    },

    async listPurchases() { return cachedList('purchases', async () => check(await sb.from('purchases').select('*').order('day', { ascending: false }))); },
    async savePurchase(p) {
      const { id, ...row } = p;
      const q = id ? sb.from('purchases').update(row).eq('id', id) : sb.from('purchases').insert(row);
      return check(await q.select('*').single());
    },
    async deletePurchase(id) { check(await sb.from('purchases').delete().eq('id', id)); },

    async listWishlist() { return hydrate(await cachedList('wishlist', async () => check(await sb.from('wishlist').select(WITH_GROUP)))); },
    async addWish(w) {
      const { product, example, group_id, ...row } = w;
      return hydrateOne(check(await sb.from('wishlist').upsert(row).select(WITH_GROUP).single()));
    },
    async setWishTarget(productId, subType, target) {
      check(await sb.from('wishlist').update({ target_price_clp: target, alerted_at: null }).eq('product_id', productId).eq('sub_type', subType));
    },
    // Vitrina pública: guarda lo que muestra la página del link (cartas, precios)
    async saveShowcaseSnapshot(snapshot) {
      const { data: { user } } = await sb.auth.getUser();
      check(await sb.from('profiles').update({ showcase_snapshot: snapshot, showcase_updated_at: new Date().toISOString() }).eq('id', user.id));
    },
    // Vitrina, "Busco": lo que pagas por esta carta (Pro). null = vuelve a la referencia
    async setWantPrice(productId, subType, price) {
      check(await sb.from('wishlist').update({ offer_price_clp: price }).eq('product_id', productId).eq('sub_type', subType));
    },
    async removeWish(productId, subType) {
      check(await sb.from('wishlist').delete().eq('product_id', productId).eq('sub_type', subType));
    },

    async listSales() { return hydrate(await cachedList('sales', async () => check(await sb.from('sales').select(WITH_GROUP).order('day', { ascending: false })))); },
    async saveSale(sale) {
      const { product, id, group_id, ...row } = sale;
      const q = id ? sb.from('sales').update(row).eq('id', id) : sb.from('sales').insert(row);
      return hydrateOne(check(await q.select(WITH_GROUP).single()));
    },
    async deleteSale(id) { check(await sb.from('sales').delete().eq('id', id)); },

    // ---- Perfil, plan y preferencias ----
    async getPriceSource() {
      const rows = await cachedList('profile', async () => check(await sb.from('profiles').select('price_source,plan,plan_until,notify_price,notify_drops').limit(1)));
      return rows[0]?.price_source || 'cl';
    },
    async setPriceSource(src) {
      const id = await userId();
      check(await sb.from('profiles').update({ price_source: src }).eq('id', id));
    },
    async getPlan() {
      const rows = await cachedList('profile', async () => check(await sb.from('profiles').select('price_source,plan,plan_until,notify_price,notify_drops').limit(1)));
      const r = rows[0];
      return r?.plan === 'pro' && (!r.plan_until || new Date(r.plan_until) > new Date()) ? 'pro' : 'free';
    },
    async getNotifyPrefs() {
      const rows = check(await sb.from('profiles').select('notify_price,notify_drops').limit(1));
      return rows[0] || { notify_price: true, notify_drops: false };
    },
    // Vitrina: contacto opcional para el PDF y ajuste general de precios
    async getSeller() {
      const rows = check(await sb.from('profiles').select('seller_alias,seller_instagram,seller_whatsapp,showcase_pct,showcase_round,want_pct,showcase_public,showcase_slug').limit(1));
      return rows[0] || null;
    },
    async saveSeller(patch) {
      const id = await userId();
      const keys = ['seller_alias', 'seller_instagram', 'seller_whatsapp', 'showcase_pct', 'showcase_round', 'want_pct', 'showcase_public', 'showcase_slug'];
      const row = Object.fromEntries(Object.entries(patch).filter(([k]) => keys.includes(k)));
      check(await sb.from('profiles').update(row).eq('id', id));
    },
    async setNotifyPrefs(prefs) {
      const id = await userId();
      const row = {};
      if ('notify_price' in prefs) row.notify_price = !!prefs.notify_price;
      if ('notify_drops' in prefs) row.notify_drops = !!prefs.notify_drops;
      check(await sb.from('profiles').update(row).eq('id', id));
    },
    // Copia de errores de la app para tu resumen diario (solo con sesión iniciada)
    async reportError(message, place) {
      const { data } = await sb.auth.getSession();
      if (!data?.session) return;
      await sb.from('app_errors').insert({ message, place: place || null, app_version: APP_VERSION });
    },
    // Sugerencias y reportes: la función "feedback" los guarda y te los manda por Telegram
    async sendFeedback({ kind, message, contact }) {
      const { error } = await sb.functions.invoke('feedback', { body: { kind, message, contact, platform: platform(), app_version: APP_VERSION } });
      if (error) throw new Error(error.message || 'No se pudo enviar');
    },
    async registerPushToken(token, platform) { check(await sb.rpc('register_push_token', { t: token, plat: platform })); },

    // Escáner (Pro): el servidor cuenta los escaneos de prueba del plan gratis (no se reinician borrando la app)
    async registerScan(consume = true) {
      const r = check(await sb.rpc('register_scan', { consumir: consume }))[0] || {};
      return { allowed: !!r.allowed, used: r.used ?? 0, limit: r.scan_limit ?? null };
    },

    // PDF de la vitrina: el servidor cuenta los del mes en el plan gratis
    async registerPdf(consume = true) {
      const r = check(await sb.rpc('register_pdf', { consumir: consume }))[0] || {};
      return { allowed: !!r.allowed, used: r.used ?? 0, limit: r.pdf_limit ?? null };
    },

    // ---- Notificaciones y novedades ----
    async listNotifications() { return check(await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50)); },
    async markNotificationsRead() { check(await sb.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)); },
    async listAnnouncements() { return check(await sb.from('announcements').select('id,title,body,url,starts_at,created_at').order('created_at', { ascending: false }).limit(20)); },

    async snapshots() {
      return check(await sb.from('portfolio_snapshots').select('day,value_clp,invested_clp').order('day').limit(730));
    },
    // El historial guarda solo los días en que el precio cambió
    async priceHistory(productId, subType) {
      return check(await sb.from('price_history').select('day,market_usd').eq('product_id', productId).eq('sub_type', subType).order('day').limit(730));
    },
  };
}
