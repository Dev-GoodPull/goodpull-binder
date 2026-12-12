// Backend de demostración: catálogo REAL de TCGplayer (todas las colecciones en inglés, con nombres en español)
// y precios de una fecha fija. Los datos del usuario quedan solo en este dispositivo.
// Se usa cuando no hay Supabase configurado. El catálogo de la demo se arma con scripts/build-demo-catalog.mjs.
import { createCatalogSource } from './catalog-source.js';
import { customProduct } from './catalog.js';
import { FREE_LIMITS } from './config.js';

const KEY = 'goodpull-demo-v5';
const OUT = 'goodpull-demo-signed-out';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
function persist(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sin almacenamiento: solo en memoria */ } }
const signedOut = () => { try { return localStorage.getItem(OUT) === '1'; } catch { return false; } };
const setSignedOut = v => { try { v ? localStorage.setItem(OUT, '1') : localStorage.removeItem(OUT); } catch { /* */ } };

export function createDemoBackend() {
  const cat = createCatalogSource('./demo/');
  let state = null;
  let starting = null;
  const authListeners = new Set();
  const DEMO_USER = { id: 'demo', email: 'modo demo' };

  function ready() {
    if (!starting) starting = (async () => {
      await cat.ready();
      const saved = load();
      if (saved) {
        state = saved;
        await cat.ensureGroups([...state.items, ...state.wishlist, ...(state.sales || [])].map(x => x.group_id));
      } else {
        await cat.ensureGroups([23821, 24722, 23237, 604]);
        state = seed();
      }
      state.notifications ||= [];
      state.announcements ||= [];
      persist(state);
    })().catch(e => { starting = null; throw e; });
    return starting;
  }

  const hydrate = it => ({
    ...it, product: it.product_id ? cat.product(it.product_id) : customProduct(it),
    hit: it.hit_product_id ? cat.product(it.hit_product_id) : null,
  });

  // Arma la colección de ejemplo con los productos ya cargados
  function seed() {
    const take = (gid, pred, n) => cat.groupProducts(gid).filter(pred).slice(0, n);
    const main = p => (p.prices[0] || { sub_type: 'Normal' }).sub_type;
    const items = [];
    const purchaseId = uid();
    const add = (p, extra = {}) => items.push({
      id: uid(), product_id: p.product_id, group_id: p.group_id, sub_type: main(p), condition: 'NM', language: 'EN',
      quantity: 1, purchase_id: null, price_paid_clp: null, manual_price_clp: null, notes: null, example: true,
      created_at: new Date().toISOString(), ...extra,
    });
    const plain = p => p.kind === 'card' && !/\(/.test(p.name);
    const PRISMATIC = 23821, CELEB = 24722, S151 = 23237, BASE = 604;
    take(PRISMATIC, p => plain(p) && ['Common', 'Uncommon'].includes(p.rarity), 40).forEach(p => add(p, { purchase_id: purchaseId }));
    take(PRISMATIC, p => /\(Poke Ball Pattern\)/.test(p.name), 6).forEach(p => add(p, { purchase_id: purchaseId }));
    take(PRISMATIC, p => /\(Master Ball Pattern\)/.test(p.name), 1).forEach(p => add(p));
    take(PRISMATIC, p => plain(p) && p.rarity === 'Double Rare', 3).forEach(p => add(p, { purchase_id: purchaseId }));
    take(PRISMATIC, p => p.rarity === 'Special Illustration Rare' && /Umbreon/.test(p.name), 1).forEach(p => add(p, { price_paid_clp: 1200000 }));
    take(CELEB, plain, 55).forEach((p, i) => add(p, { quantity: i % 7 === 0 ? 2 : 1 }));
    take(S151, plain, 120).forEach(p => add(p));
    take(BASE, p => p.kind === 'card' && /Charizard|Blastoise|Pikachu/.test(p.name), 3).forEach(p => add(p, { condition: 'LP', price_paid_clp: 25000 }));
    take(CELEB, p => p.kind === 'sealed' && /Elite Trainer/.test(p.name), 1).forEach(p => add(p, { price_paid_clp: 64990, sealed_status: 'sellado' }));

    const purchases = [
      { id: purchaseId, day: '2026-09-20', store: 'Tienda ejemplo', description: 'Booster Bundle Prismatic Evolutions', total_clp: 52990, notes: 'Compra de ejemplo', example: true },
      { id: uid(), day: '2026-09-02', store: 'Tienda ejemplo', description: '12 sobres 151 (lote)', total_clp: 78000, notes: 'Compra de ejemplo', example: true },
    ];
    const wishlist = take(PRISMATIC, p => p.rarity === 'Special Illustration Rare' && /Sylveon|Espeon/.test(p.name), 2)
      .map((p, i) => ({ product_id: p.product_id, group_id: p.group_id, sub_type: main(p), target_price_clp: i === 0 ? 400000 : null, example: true }));
    const sold = take(S151, p => plain(p) && p.rarity === 'Double Rare', 1)[0];
    const sales = sold ? [{
      id: uid(), product_id: sold.product_id, group_id: sold.group_id, sub_type: main(sold), condition: 'NM', language: 'EN', quantity: 1,
      day: '2026-09-25', price_clp: 9000, fees_clp: 500, cost_clp: 3000, market_clp: 8000,
      purchase_id: null, channel: 'Venta en persona', buyer: null, notes: 'Venta de ejemplo', example: true,
    }] : [];
    const syl = wishlist[0] && cat.product(wishlist[0].product_id);
    const notifications = syl ? [{
      id: uid(), kind: 'price_alert', title: `${syl.name_es || syl.name.replace(/\s+-\s+\S+$/, '')} llegó a tu precio`,
      body: 'Ejemplo de alerta de precio: así te avisamos cuando una carta de tus deseos baja a tu precio objetivo.',
      data: { product_id: syl.product_id, sub_type: wishlist[0].sub_type }, created_at: new Date().toISOString(), read_at: null,
    }] : [];
    const announcements = [{
      id: uid(), title: '¡Nuevo drop GoodPull disponible!', body: 'Ejemplo de novedad: así se ven los avisos de drops cuando los activas.',
      url: null, starts_at: new Date().toISOString(), created_at: new Date().toISOString(),
    }];
    return { items, purchases, wishlist, sales, notifications, announcements, hasExamples: true, scans: {} };
  }

  const save = () => persist(state);
  const groupOf = pid => cat.groupOf(pid);

  const api = {
    demo: true,
    ready,

    // ---- Cuenta (en la demo no hay correo real: cualquier dato entra) ----
    async currentUser() { return signedOut() ? null : DEMO_USER; },
    onAuth(cb) { authListeners.add(cb); return () => authListeners.delete(cb); },
    async signIn() { setSignedOut(false); authListeners.forEach(f => f(DEMO_USER, 'SIGNED_IN')); },
    async signUp() { return { needsCode: true }; },
    async verifyCode(email, code, type) {
      if (!/^\d{6,10}$/.test(String(code))) throw new Error('Token has expired or is invalid');
      setSignedOut(false); authListeners.forEach(f => f(DEMO_USER, type === 'recovery' ? 'PASSWORD_RECOVERY' : 'SIGNED_IN'));
    },
    async resendCode() {},
    async resetPassword() {},
    async updatePassword() {},
    async signOut() { setSignedOut(true); authListeners.forEach(f => f(null, 'SIGNED_OUT')); },
    async deleteAccount() {
      await ready();
      state = { items: [], purchases: [], wishlist: [], sales: [], notifications: [], announcements: state.announcements, hasExamples: false, plan: state.plan, scans: {} };
      save();
    },

    // ---- Catálogo ----
    getFx: () => cat.getFx(),
    listSets: () => cat.listSets(),
    getSetProducts: gid => cat.getSetProducts(gid),
    searchProducts: (q, kind) => cat.searchProducts(q, kind),
    findByNumber: (n, t, g) => cat.findByNumber(n, t, g),
    findProduct: pid => cat.findProduct(pid),
    lastPriceUpdate: () => cat.asOf(),

    // ---- Mi colección ----
    async listItems() {
      await ready();
      await cat.ensureGroups(state.items.filter(x => x.hit_product_id).map(x => groupOf(x.hit_product_id) || x.group_id));
      return state.items.map(hydrate).filter(x => x.product);
    },
    async saveItem(item) {
      await ready();
      const { product, ...row } = item;
      delete row.hit;
      row.showcase_qty = Math.max(0, Math.min(Number(row.showcase_qty) || 0, Number(row.quantity) || 0)); // como el servidor
      row.group_id = row.group_id || (row.product_id ? groupOf(row.product_id) : null);
      if (row.id && state.items.some(x => x.id === row.id)) state.items = state.items.map(x => (x.id === row.id ? { ...x, ...row } : x));
      else { row.id = row.id && !String(row.id).startsWith('tmp-') ? row.id : uid(); row.created_at = new Date().toISOString(); state.items.push(row); }
      save();
      return hydrate(state.items.find(x => x.id === row.id));
    },
    async deleteItem(id) { await ready(); state.items = state.items.filter(x => x.id !== id); save(); },
    async importItems(rows) {
      await ready();
      if ((state.plan || 'free') !== 'pro') throw new Error('PLAN_LIMIT: importar es parte de Pro');
      const added = rows.map(r => ({ id: uid(), condition: 'NM', language: 'EN', quantity: 1, created_at: new Date().toISOString(), ...r, group_id: groupOf(r.product_id) }));
      state.items.push(...added); save();
      return added.length;
    },

    async listPurchases() { await ready(); return [...state.purchases].sort((a, b) => b.day.localeCompare(a.day)); },
    async savePurchase(p) {
      await ready();
      if (!p.id && (state.plan || 'free') !== 'pro' && state.purchases.length >= FREE_LIMITS.purchases) throw new Error('PLAN_LIMIT');
      if (p.id) state.purchases = state.purchases.map(x => (x.id === p.id ? { ...x, ...p } : x));
      else { p = { ...p, id: uid() }; state.purchases.push(p); }
      save();
      return state.purchases.find(x => x.id === p.id);
    },
    async deletePurchase(id) {
      await ready();
      state.purchases = state.purchases.filter(x => x.id !== id);
      state.items = state.items.map(x => (x.purchase_id === id ? { ...x, purchase_id: null } : x));
      save();
    },

    async listWishlist() { await ready(); return state.wishlist.map(hydrate).filter(x => x.product); },
    async addWish(w) {
      await ready();
      const { product, ...row } = w;
      row.group_id = row.group_id || groupOf(row.product_id);
      state.wishlist = state.wishlist.filter(x => !(x.product_id === row.product_id && x.sub_type === row.sub_type));
      state.wishlist.push(row); save();
      return hydrate(row);
    },
    async setWishTarget(pid, sub, target) {
      await ready();
      state.wishlist = state.wishlist.map(w => (w.product_id === pid && w.sub_type === sub ? { ...w, target_price_clp: target, alerted_at: null } : w));
      save();
    },
    async saveShowcaseSnapshot(snapshot) { await ready(); state.showcaseSnapshot = snapshot; save(); },
    async setWantPrice(pid, sub, price) {
      await ready();
      if (price != null && (state.plan || 'free') !== 'pro') throw new Error('PLAN_LIMIT: Tu precio en Busco es parte de Pro');
      state.wishlist = state.wishlist.map(w => (w.product_id === pid && w.sub_type === sub ? { ...w, offer_price_clp: price } : w));
      save();
    },
    async removeWish(pid, sub) { await ready(); state.wishlist = state.wishlist.filter(x => !(x.product_id === pid && x.sub_type === sub)); save(); },

    async listSales() { await ready(); return (state.sales || []).map(hydrate).filter(x => x.product).sort((a, b) => b.day.localeCompare(a.day)); },
    async saveSale(sale) {
      await ready();
      const { product, ...row } = sale;
      row.group_id = row.group_id || (row.product_id ? groupOf(row.product_id) : null);
      state.sales = state.sales || [];
      if (!row.id && (state.plan || 'free') !== 'pro' && state.sales.length >= FREE_LIMITS.sales) throw new Error('PLAN_LIMIT');
      if (row.id) state.sales = state.sales.map(x => (x.id === row.id ? { ...x, ...row } : x));
      else { row.id = uid(); state.sales.push(row); }
      save();
      return hydrate(state.sales.find(x => x.id === row.id));
    },
    async deleteSale(id) { await ready(); state.sales = (state.sales || []).filter(x => x.id !== id); save(); },

    // ---- Preferencias y plan ----
    async getPriceSource() { await ready(); return state.priceSource || 'cl'; },
    async setPriceSource(src) { await ready(); state.priceSource = src; save(); },
    async getPlan() { await ready(); return state.plan || 'free'; },
    async setDemoPlan(plan) { await ready(); state.plan = plan; save(); },
    async getNotifyPrefs() { await ready(); return state.notify || { notify_price: true, notify_drops: false }; },
    async setNotifyPrefs(prefs) { await ready(); state.notify = { ...(state.notify || { notify_price: true, notify_drops: false }), ...prefs }; save(); },
    async getSeller() { await ready(); return state.seller || null; },
    async saveSeller(patch) { await ready(); state.seller = { ...(state.seller || {}), ...patch }; save(); },
    async registerPushToken() {},
    async reportError() {},

    // Escáner: en la demo se cuenta en este dispositivo (en la app real, en el servidor)
    // El escáner es de Pro; el plan gratis tiene escaneos de prueba en total (no se renuevan)
    async registerScan(consume = true) {
      await ready();
      state.scans ||= {};
      const used = state.scans.trial || 0, lim = FREE_LIMITS.scansTrial;
      if ((state.plan || 'free') === 'pro') return { allowed: true, used, limit: null };
      if (used >= lim) return { allowed: false, used, limit: lim };
      if (consume) { state.scans.trial = used + 1; save(); }
      return { allowed: true, used: used + (consume ? 1 : 0), limit: lim };
    },
    // PDF de la vitrina: en la demo se cuentan en este dispositivo, por mes
    async registerPdf(consume = true) {
      await ready();
      const m = new Date().toISOString().slice(0, 7);
      state.pdfs ||= {};
      const used = state.pdfs[m] || 0, lim = FREE_LIMITS.pdfsMonth ?? 2;
      if ((state.plan || 'free') === 'pro') { if (consume) { state.pdfs[m] = used + 1; save(); } return { allowed: true, used: used + (consume ? 1 : 0), limit: null }; }
      if (used >= lim) return { allowed: false, used, limit: lim };
      if (consume) { state.pdfs[m] = used + 1; save(); }
      return { allowed: true, used: used + (consume ? 1 : 0), limit: lim };
    },
    async sendFeedback(f) { await ready(); state.feedback = [...(state.feedback || []), { ...f, at: new Date().toISOString() }].slice(-20); save(); },

    // ---- Notificaciones y novedades ----
    async listNotifications() { await ready(); return [...state.notifications].sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async markNotificationsRead() { await ready(); const now = new Date().toISOString(); state.notifications = state.notifications.map(n => ({ ...n, read_at: n.read_at || now })); save(); },
    async listAnnouncements() { await ready(); return [...state.announcements].sort((a, b) => b.created_at.localeCompare(a.created_at)); },

    async snapshots() { return []; },
    async priceHistory() { return []; },

    // Solo demo
    async clearExamples() {
      await ready();
      state.items = state.items.filter(x => !x.example);
      state.purchases = state.purchases.filter(x => !x.example);
      state.wishlist = state.wishlist.filter(x => !x.example);
      state.sales = (state.sales || []).filter(x => !x.example);
      state.hasExamples = false; save();
    },
    hasExamples() { return !!state?.hasExamples; },
  };
  return api;
}
