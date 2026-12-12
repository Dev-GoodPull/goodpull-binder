import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { backend } from './backend.js';
import { loadPref, priceClp, savePref, subLabel, unitClp } from './format.js';
import { friendlyError } from './legal.js';
import { cardKey, cardName, setDisplayLang, setTitle } from './catalog.js';
import { reportError, setMonitoringUser, setErrorSink } from './monitoring.js';
import { LIMITS } from './plans.js';
import { enqueue, flushQueue, isNetworkError, isOffline, readQueue, tmpId } from './offline.js';
import { syncPushToken } from './push.js';

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

const SELLER_DEFAULT = { seller_alias: '', seller_instagram: '', seller_whatsapp: '', showcase_pct: 100, showcase_round: 0, want_pct: 100, showcase_public: false, showcase_slug: '' };

export function StoreProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = cargando · null = sin cuenta
  const [guest, setGuestState] = useState(() => loadPref('gp-guest', '') === '1'); // explorando sin cuenta
  const [fx, setFx] = useState({ usd_clp: 950 });
  const [sets, setSets] = useState([]);
  const [items, setItems] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [sales, setSales] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [annSeen, setAnnSeen] = useState(() => loadPref('gp-ann-seen', ''));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [activePurchase, setActivePurchase] = useState(null); // compra a la que se asocian las cartas que agregas
  const [plan, setPlan] = useState('free');
  const [priceSource, setPriceSourceState] = useState(() => loadPref('gp-price-source', 'cl'));
  const [paywall, setPaywall] = useState(null);       // motivo por el que se abrió la pantalla Pro
  const [accountPrompt, setAccountPrompt] = useState(null); // motivo por el que se pide crear cuenta
  const [scanner, setScanner] = useState(null);       // { groupId } cuando el escáner está abierto
  const [scanStatus, setScanStatus] = useState({ used: 0, limit: LIMITS.free.scansTrial });
  const [pdfStatus, setPdfStatus] = useState({ used: 0, limit: LIMITS.free.pdfsMonth });
  const [seller, setSellerState] = useState(SELLER_DEFAULT); // vitrina: contacto y ajuste de precios
  const [opening, setOpening] = useState(null);       // { item, groupId }: abriendo un producto sellado (las cartas que agregas quedan en su compra)
  const [recovery, setRecovery] = useState(false);    // entró con el código de "olvidé mi contraseña"
  const [pending, setPending] = useState(0);          // cambios guardados sin señal, por enviar
  const [notifyPrefs, setNotifyPrefsState] = useState(() => ({
    notify_price: loadPref('gp-notify-price', '1') === '1',
    notify_drops: loadPref('gp-notify-drops', '0') === '1',
  }));
  const [defaultLang, setDefaultLangState] = useState(() => loadPref('binder-lang', 'EN'));
  setDisplayLang(defaultLang);
  const setDefaultLang = useCallback(l => { setDisplayLang(l); setDefaultLangState(l); savePref('binder-lang', l); }, []);
  const setGuest = useCallback(v => { setGuestState(v); savePref('gp-guest', v ? '1' : ''); }, []);
  const uidRef = useRef(null);

  // ----- Sesión -----
  useEffect(() => {
    let alive = true;
    backend.currentUser().then(u => alive && setUser(u)).catch(() => alive && setUser(null));
    const off = backend.onAuth((u, event) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (!u) { setActivePurchase(null); setOpening(null); setScanner(null); setPaywall(null); setPlan('free'); }
      setMonitoringUser(u?.id);
      setErrorSink(u ? (msg, place) => backend.reportError?.(msg, place) : null);
      setUser(u);
    });
    return () => { alive = false; off(); };
  }, []);
  useEffect(() => { uidRef.current = user?.id || null; if (user) { setGuest(false); setAccountPrompt(null); } }, [user, setGuest]);

  const notify = useCallback(msg => { setToast(msg); setTimeout(() => setToast(t => (t === msg ? null : t)), 2600); }, []);

  // ----- Cargar datos -----
  const reload = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [f, s] = await Promise.all([backend.getFx(), backend.listSets()]);
      setFx(f); setSets(s);
      if (user) {
        const [i, p, w, sa, pl] = await Promise.all([backend.listItems(), backend.listPurchases(), backend.listWishlist(), backend.listSales(), backend.getPlan()]);
        setItems(i); setPurchases(p); setWishlist(w); setSales(sa); setPlan(pl);
        backend.getPriceSource().then(v => { setPriceSourceState(v); savePref('gp-price-source', v); }).catch(() => {});
        backend.registerScan(false).then(r => setScanStatus({ used: r.used, limit: r.limit })).catch(() => {});
        backend.registerPdf(false).then(r => setPdfStatus({ used: r.used, limit: r.limit })).catch(() => {});
        backend.listNotifications().then(setNotifications).catch(() => {});
        backend.listAnnouncements().then(setAnnouncements).catch(() => {});
        setPending((await readQueue(user.id)).length);
      } else { setItems([]); setPurchases([]); setWishlist([]); setSales([]); setNotifications([]); setAnnouncements([]); }
    } catch (e) { console.error(e); reportError(e); setError(friendlyError(e.message)); }
    setLoading(false);
  }, [user]);

  useEffect(() => { if (user !== undefined) reload(); }, [user, reload]);

  // Al iniciar sesión: si la persona eligió sus avisos en ESTE celular antes de tener cuenta (bienvenida),
  // se guardan en su cuenta; si no, manda lo que ya tiene guardado su cuenta (nunca se activan avisos sin que lo pida).
  useEffect(() => {
    if (!user) return;
    if (loadPref('gp-notify-pending', '') === '1') {
      backend.setNotifyPrefs(notifyPrefs).then(() => savePref('gp-notify-pending', '')).catch(() => {});
    } else {
      backend.getNotifyPrefs().then(p => {
        if (!p) return;
        setNotifyPrefsState({ notify_price: !!p.notify_price, notify_drops: !!p.notify_drops });
        savePref('gp-notify-price', p.notify_price ? '1' : '0');
        savePref('gp-notify-drops', p.notify_drops ? '1' : '0');
      }).catch(() => {});
    }
    backend.getSeller?.().then(v => v && setSellerState(x => ({ ...x, ...Object.fromEntries(Object.entries(v).filter(([, val]) => val != null)) }))).catch(() => {});
    syncPushToken(backend);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // ----- Sin señal: enviar los cambios pendientes cuando vuelve la conexión -----
  const flush = useCallback(async () => {
    const id = uidRef.current; if (!id || isOffline()) return;
    const n = await flushQueue(id, backend);
    const left = (await readQueue(id)).length;
    setPending(left);
    if (n > 0) { notify(left ? `Se sincronizaron ${n} cambios` : 'Tus cambios sin señal ya se guardaron'); reload(); }
  }, [notify, reload]);
  useEffect(() => {
    const on = () => flush();
    window.addEventListener('online', on);
    document.addEventListener('visibilitychange', on);
    return () => { window.removeEventListener('online', on); document.removeEventListener('visibilitychange', on); };
  }, [flush]);
  useEffect(() => { if (user && pending) flush(); }, [user, pending, flush]);

  // Pide cuenta para acciones que guardan datos (explorando sin cuenta se puede mirar todo)
  const requireAccount = useCallback(reason => {
    if (user) return true;
    setAccountPrompt(reason || 'Crea tu cuenta gratis para guardar tu colección.');
    return false;
  }, [user]);

  // ----- Acciones de colección -----
  const saveItem = useCallback(async item => {
    if (!requireAccount()) throw new Error('Necesitas una cuenta');
    const saved = await backend.saveItem(item);
    setItems(list => (list.some(x => x.id === saved.id) ? list.map(x => (x.id === saved.id ? saved : x)) : [...list, saved]));
    return saved;
  }, [requireAccount]);

  const deleteItem = useCallback(async id => { await backend.deleteItem(id); setItems(l => l.filter(x => x.id !== id)); }, []);

  // Guardado local + cola cuando no hay señal
  const offlineSave = useCallback(async (row, product) => {
    const local = { ...row, id: row.id || tmpId(), product };
    setItems(list => (list.some(x => x.id === local.id) ? list.map(x => (x.id === local.id ? local : x)) : [...list, local]));
    const { product: _p, ...plain } = local;
    setPending(await enqueue(user.id, { op: 'save', item: plain }));
    return local;
  }, [user]);
  const offlineDelete = useCallback(async id => {
    setItems(l => l.filter(x => x.id !== id));
    setPending(await enqueue(user.id, { op: 'delete', id }));
  }, [user]);

  // Suma o resta copias de una carta en una versión (crea o elimina el registro). Funciona sin señal.
  // Es instantáneo: la pantalla cambia al tiro y el guardado sigue por detrás, en orden por cada carta
  // (si tocas + varias veces seguidas no se pierde ninguna). Si el servidor lo rechaza, se deshace y avisa.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const confirmedRef = useRef(new Map()); // clave → último registro guardado en el servidor (o null)
  const lanesRef = useRef(new Map());     // clave → cola de guardados pendientes
  const pendingRef = useRef(new Map());   // clave → cuántos guardados faltan
  const keyOf = r => [r.product_id, r.sub_type, r.condition || 'NM', r.language || 'EN', r.purchase_id || null].join('|');

  const adjust = useCallback((product, subType, delta, extra = {}) => {
    if (!requireAccount('Crea tu cuenta gratis para guardar las cartas que tienes.')) return false;
    const fresh = {
      product_id: product.product_id, sub_type: subType, quantity: delta, condition: 'NM', language: defaultLang,
      purchase_id: null, price_paid_clp: null, manual_price_clp: null, ...extra,
    };
    const list0 = itemsRef.current;
    const match = x => keyOf(x) === keyOf(fresh);
    const base = list0.find(match) || (delta < 0 ? list0.find(x => x.product_id === product.product_id && x.sub_type === subType) : null);
    if (!base && delta <= 0) return false;
    const key = base ? keyOf(base) : keyOf(fresh);
    const optId = 'opt-' + key;
    // Sin guardados pendientes, lo que se ve es lo del servidor: se toma como punto de partida
    if (!(pendingRef.current.get(key) > 0)) confirmedRef.current.set(key, base && !String(base.id).startsWith('opt-') ? base : null);

    // 1) En pantalla, al tiro
    setItems(list => {
      const f = list.find(x => keyOf(x) === key);
      if (f) {
        const q = (f.quantity || 0) + delta;
        return q <= 0 ? list.filter(x => x !== f) : list.map(x => (x === f ? { ...x, quantity: q } : x));
      }
      return delta > 0 ? [...list, { ...fresh, id: optId, product, group_id: product.group_id }] : list;
    });

    // 2) En el servidor, en orden
    pendingRef.current.set(key, (pendingRef.current.get(key) || 0) + 1);
    const run = async () => {
      const cur = confirmedRef.current.get(key);
      let row = null, del = null;
      if (cur) {
        const q = (cur.quantity || 0) + delta;
        if (q <= 0) del = cur.id; else { const { product: _p, ...f } = cur; row = { ...f, quantity: q }; }
      } else if (delta > 0) row = fresh;
      else return;
      const left = () => { const n = (pendingRef.current.get(key) || 1) - 1; pendingRef.current.set(key, n); return n; };
      const offline = isOffline() || String(del || row?.id || '').startsWith('tmp-');
      try {
        if (offline) throw new Error('offline');
        if (del) {
          await backend.deleteItem(del);
          confirmedRef.current.set(key, null);
          left();
          return;
        }
        const saved = await backend.saveItem(row);
        confirmedRef.current.set(key, saved);
        const more = left() > 0;
        // Si quedan toques pendientes se respeta la cantidad que ya ves; si no, queda lo del servidor
        setItems(list => {
          const i = list.findIndex(x => x.id === saved.id || x.id === optId || keyOf(x) === key);
          if (i === -1) return more ? list : [...list, saved];
          const next = [...list]; next[i] = more ? { ...saved, quantity: list[i].quantity } : saved;
          return next;
        });
      } catch (e) {
        if (offline || isNetworkError(e)) {
          left();
          setItems(list => list.filter(x => x.id !== optId));
          if (del) await offlineDelete(del);
          else confirmedRef.current.set(key, await offlineSave(row, product));
          return;
        }
        // Rechazado (ej. límite del plan): se deshace lo que se mostró
        pendingRef.current.set(key, 0);
        confirmedRef.current.delete(key);
        setItems(list => {
          const rest = list.filter(x => x.id !== optId && keyOf(x) !== key);
          return cur ? [...rest, cur] : rest;
        });
        notify(friendlyError(e.message));
      }
    };
    const lane = (lanesRef.current.get(key) || Promise.resolve()).then(run, run);
    lanesRef.current.set(key, lane);
    return true;
  }, [requireAccount, defaultLang, offlineSave, offlineDelete, notify]);

  const savePurchase = useCallback(async p => {
    if (!requireAccount()) throw new Error('Necesitas una cuenta');
    const saved = await backend.savePurchase(p);
    setPurchases(l => [saved, ...l.filter(x => x.id !== saved.id)].sort((a, b) => String(b.day).localeCompare(String(a.day))));
    return saved;
  }, [requireAccount]);
  const deletePurchase = useCallback(async id => {
    await backend.deletePurchase(id);
    setPurchases(l => l.filter(x => x.id !== id));
    setItems(l => l.map(x => (x.purchase_id === id ? { ...x, purchase_id: null } : x)));
  }, []);

  const toggleWish = useCallback(async (product, subType) => {
    if (!requireAccount('Crea tu cuenta gratis para guardar tu lista de deseos.')) return;
    const on = wishlist.some(w => w.product_id === product.product_id && w.sub_type === subType);
    if (on) {
      await backend.removeWish(product.product_id, subType);
      setWishlist(l => l.filter(w => !(w.product_id === product.product_id && w.sub_type === subType)));
    } else {
      const w = await backend.addWish({ product_id: product.product_id, sub_type: subType, target_price_clp: null });
      setWishlist(l => [...l, { ...w, product: w.product || product }]);
    }
  }, [wishlist, requireAccount]);

  const setWishTarget = useCallback(async (w, target) => {
    await backend.setWishTarget(w.product_id, w.sub_type, target);
    setWishlist(l => l.map(x => (x.product_id === w.product_id && x.sub_type === w.sub_type ? { ...x, target_price_clp: target, alerted_at: null } : x)));
  }, []);

  // Vender: registra la venta y descuenta las unidades del ítem
  const sellItem = useCallback(async (item, { quantity, price_clp, fees_clp, day, channel, buyer, notes, fromShowcase }) => {
    const q = Math.min(quantity, item.quantity);
    const sale = await backend.saveSale({
      product_id: item.product?.custom ? null : item.product_id, custom_name: item.custom_name || null, sub_type: item.sub_type, condition: item.condition || 'NM', language: item.language || 'EN',
      graded: item.graded || null, quantity: q, price_clp, fees_clp: fees_clp || 0, day,
      // Costo unitario si lo sabemos (sellados de una compra guardan su precio; las cartas que salieron de un sobre, no)
      cost_clp: item.price_paid_clp ?? null,
      market_clp: Math.round(unitClp(item, Number(fx.usd_clp) || 950, priceSource)),
      purchase_id: item.purchase_id || null, channel: channel || null, buyer: buyer || null, notes: notes || null,
    });
    setSales(l => [{ ...sale, product: sale.product || item.product }, ...l]);
    if (item.quantity - q <= 0) { await backend.deleteItem(item.id); setItems(l => l.filter(x => x.id !== item.id)); }
    else await saveItem({ ...item, quantity: item.quantity - q, ...(fromShowcase ? { showcase_qty: Math.max(0, (item.showcase_qty || 0) - q) } : {}) });
    return sale;
  }, [fx, saveItem, priceSource]);

  // Anular una venta: devuelve las unidades a la colección
  const undoSale = useCallback(async sale => {
    await backend.deleteSale(sale.id);
    setSales(l => l.filter(x => x.id !== sale.id));
    const sealed = sale.product?.kind === 'sealed';
    await saveItem({
      product_id: sale.product_id, custom_name: sale.custom_name || null, sub_type: sale.sub_type, condition: sale.condition, language: sale.language, graded: sale.graded,
      quantity: sale.quantity, purchase_id: sale.purchase_id, price_paid_clp: sale.cost_clp, manual_price_clp: null, notes: null,
      ...(sealed ? { sealed_status: 'sellado' } : {}),
    });
  }, [saveItem]);

  // Venta de varias cosas juntas (lote): cada línea { item, quantity, price_clp }. Devuelve el resumen.
  const sellLot = useCallback(async (lines, extra) => {
    if (!lines.length) return { received: 0, profit: null };
    if (!isProRef.current && sales.length + lines.length > (LIMITS.free.sales)) throw new Error('PLAN_LIMIT');
    let received = 0, cost = 0, known = true;
    for (const l of lines) {
      const s = await sellItem(l.item, { ...extra, quantity: l.quantity, price_clp: l.price_clp, fees_clp: l.fees_clp || 0 });
      received += (Number(s.price_clp) || 0) - (Number(s.fees_clp) || 0);
      if (s.cost_clp != null) cost += s.cost_clp * s.quantity; else known = false;
    }
    return { received, profit: known ? received - cost : null, cost };
  }, [sellItem, sales]);

  // ----- Productos sellados -----
  // Separa "qty" unidades de un registro (ej. abrir 1 de 3 ETB) y les aplica "changes". Devuelve el registro cambiado.
  const splitItem = useCallback(async (item, qty, changes) => {
    const { product, hit, ...base } = item;
    const n = Math.max(1, Math.min(qty, item.quantity));
    if (n >= item.quantity) return saveItem({ ...base, ...changes });
    await saveItem({ ...base, quantity: item.quantity - n });
    const { id, created_at, ...copy } = base;
    return saveItem({ ...copy, ...changes, quantity: n });
  }, [saveItem]);
  // Abrir: deja de sumar valor (el costo sigue invertido) y queda "con cartas por registrar"
  const openSealed = useCallback(async (item, qty = 1) => {
    const opened = await splitItem(item, qty, { sealed_status: 'abierto', opened_at: new Date().toISOString(), cards_pending: true });
    setOpening({ item: opened, groupId: item.product?.group_id || null });
    const pu = purchases.find(x => x.id === item.purchase_id);
    if (pu) setActivePurchase(pu);
    return opened;
  }, [splitItem, purchases]);
  const keepSealed = useCallback((item, qty) => splitItem(item, qty ?? item.quantity, { sealed_status: 'sellado' }), [splitItem]);
  // Terminar de registrar: guarda la mejor carta ("¡Good pull!")
  const finishOpening = useCallback(async (item, hit) => {
    const { product, hit: _h, ...base } = item;
    const saved = await saveItem({ ...base, cards_pending: false, hit_product_id: hit?.product?.product_id ?? null, hit_sub_type: hit?.sub ?? null });
    setOpening(o => (o?.item.id === item.id ? null : o));
    setActivePurchase(a => (a && a.id === item.purchase_id ? null : a));
    return saved;
  }, [saveItem]);

  // Compra guiada: crea la compra y sus productos (cada uno con cuántos abres, guardas o decides después)
  const recordPurchase = useCallback(async (purchase, lines) => {
    const saved = await savePurchase(purchase);
    const opened = [];
    for (const l of lines) {
      const base = {
        product_id: l.product.custom ? null : l.product.product_id, custom_name: l.product.custom ? l.product.name : null,
        sub_type: l.product.prices?.[0]?.sub_type || 'Normal', condition: 'NM', language: defaultLang,
        purchase_id: saved.id, price_paid_clp: l.price != null && l.price !== '' ? Number(l.price) : null, manual_price_clp: null, notes: null,
      };
      if (l.product.kind === 'card') { await saveItem({ ...base, quantity: l.quantity }); continue; }
      const parts = [['abierto', l.open], ['sellado', l.keep], ['pendiente', l.later]].filter(([, q]) => q > 0);
      for (const [status, q] of parts) {
        const it = await saveItem({ ...base, quantity: q, sealed_status: status,
          ...(status === 'abierto' ? { opened_at: new Date().toISOString(), cards_pending: true } : {}) });
        if (status === 'abierto') opened.push(it);
      }
    }
    return { purchase: saved, opened };
  }, [savePurchase, saveItem, defaultLang]);

  // Importar colección desde CSV (Pro)
  const importItems = useCallback(async rows => {
    const n = await backend.importItems(rows);
    await reload();
    return n;
  }, [reload]);

  // ----- Plan -----
  const limits = LIMITS[plan] || LIMITS.free;
  const isPro = plan === 'pro';
  const isProRef = useRef(isPro); isProRef.current = isPro;
  const openPaywall = useCallback(reason => { if (requireAccount('Crea tu cuenta gratis para hacerte Pro.')) setPaywall(reason || 'default'); }, [requireAccount]);
  const refreshPlan = useCallback(async () => { const p = await backend.getPlan(); setPlan(p); return p; }, []);
  // ¿Puede hacer esto con su plan? Si no, abre la pantalla Pro y devuelve false
  const allow = useCallback(feature => {
    if (!requireAccount()) return false;
    const ok = feature === 'purchases' ? purchases.length < limits.purchases
      : feature === 'sales' ? sales.length < limits.sales
      : feature === 'scans' ? (isPro || scanStatus.limit == null || scanStatus.used < scanStatus.limit)
      : Boolean(limits[feature]);
    if (!ok) setPaywall(feature);
    return ok;
  }, [purchases, sales, limits, isPro, scanStatus, requireAccount]);

  // Abrir el escáner: es de Pro; el plan gratis puede usarlo mientras le queden escaneos de prueba
  const openScanner = useCallback(v => { if (v && !allow('scans')) return; setScanner(v); }, [allow]);

  // PDF de la vitrina: el plan gratis tiene pdfsMonth al mes (los cuenta el servidor).
  // check() solo pregunta; consume() lo descuenta cuando el PDF ya se creó. Sin señal se permite.
  const pdfQuota = useMemo(() => ({
    async check() {
      if (!requireAccount('Crea tu cuenta gratis para crear el PDF de tu vitrina.')) return false;
      try {
        const r = await backend.registerPdf(false);
        setPdfStatus({ used: r.used, limit: r.limit });
        if (!r.allowed) setPaywall('pdfs');
        return r.allowed;
      } catch { return true; } // si el servidor no responde, el PDF se crea igual (no se cuenta)
    },
    async consume() {
      try {
        const r = await backend.registerPdf(true);
        setPdfStatus({ used: r.used, limit: r.limit });
        if (!r.allowed) setPaywall('pdfs');
        return r.allowed;
      } catch { return true; }
    },
  }), [requireAccount]);

  // Consume un escaneo (lo cuenta el servidor). Sin señal se permite y no se cuenta.
  const consumeScan = useCallback(async () => {
    if (!requireAccount('Crea tu cuenta gratis para escanear y guardar tus cartas.')) return false;
    try {
      const r = await backend.registerScan(true);
      setScanStatus({ used: r.used, limit: r.limit });
      if (!r.allowed) setPaywall('scans');
      return r.allowed;
    } catch (e) { return isNetworkError(e); }
  }, [requireAccount]);

  // ----- Notificaciones -----
  const setNotifyPrefs = useCallback(async prefs => {
    setNotifyPrefsState(p => ({ ...p, ...prefs }));
    if ('notify_price' in prefs) savePref('gp-notify-price', prefs.notify_price ? '1' : '0');
    if ('notify_drops' in prefs) savePref('gp-notify-drops', prefs.notify_drops ? '1' : '0');
    if (user) await backend.setNotifyPrefs(prefs).catch(() => notify('No se pudo guardar. Revisa tu conexión.'));
    else savePref('gp-notify-pending', '1'); // se guardará en la cuenta al iniciar sesión
  }, [user, notify]);
  const unread = useMemo(() => notifications.filter(n => !n.read_at).length
    + announcements.filter(a => !annSeen || a.created_at > annSeen).length, [notifications, announcements, annSeen]);
  const markAllSeen = useCallback(async () => {
    const now = new Date().toISOString();
    setAnnSeen(now); savePref('gp-ann-seen', now);
    if (notifications.some(n => !n.read_at)) {
      setNotifications(l => l.map(n => ({ ...n, read_at: n.read_at || now })));
      backend.markNotificationsRead().catch(() => {});
    }
  }, [notifications]);

  // ----- Derivados -----
  const rate = Number(fx.usd_clp) || 950;
  const setPriceSource = useCallback(async src => {
    setPriceSourceState(src); savePref('gp-price-source', src);
    if (user) await backend.setPriceSource(src).catch(() => {});
  }, [user]);
  const priceOf = useCallback((product, subType, lang) => priceClp(product, subType, lang || defaultLang, rate, priceSource), [rate, priceSource, defaultLang]);
  const valueOf = useCallback(item => unitClp(item, rate, priceSource), [rate, priceSource]);

  // ----- Vitrina (vendo / cambio) -----
  const showcase = useMemo(() => items.filter(it => it.showcase_qty > 0 && it.quantity > 0 && it.product), [items]);
  const saveSeller = useCallback(async patch => {
    setSellerState(x => ({ ...x, ...patch }));
    if (user) await backend.saveSeller(patch);
  }, [backend, user]);
  // Precio en la vitrina: tu precio (Pro) o la referencia con tu ajuste general (Pro); en el plan gratis, la referencia
  const roundTo = (v, step) => (step ? Math.max(step, Math.round(v / step) * step) : Math.round(v));
  // Vitrina, "Busco": cuánto pagas por una carta que buscas (gratis: referencia · Pro: tu precio o tu %)
  const wantPrice = useCallback(w => {
    const base = priceOf(w.product, w.sub_type).clp || 0;
    if (!isPro) return Math.round(base);
    if (w.offer_price_clp != null) return Number(w.offer_price_clp);
    return roundTo(base * (Number(seller.want_pct) || 100) / 100, Number(seller.showcase_round) || 0);
  }, [priceOf, isPro, seller]);
  const setWantPrice = useCallback(async (w, price) => {
    if (!isPro) { setPaywall('showcaseEdit'); return; }
    const v = price === '' || price == null ? null : Math.max(0, Math.round(Number(price)) || 0);
    setWishlist(l => l.map(x => (x.product_id === w.product_id && x.sub_type === w.sub_type ? { ...x, offer_price_clp: v } : x)));
    try { await backend.setWantPrice(w.product_id, w.sub_type, v); } catch (e) { notify(friendlyError(e.message)); }
  }, [isPro, notify]);

  const showcasePrice = useCallback(item => {
    const base = unitClp(item, rate, priceSource);
    if (!isPro) return Math.round(base);
    if (item.showcase_price_clp != null) return Number(item.showcase_price_clp);
    return roundTo(base * (Number(seller.showcase_pct) || 100) / 100, Number(seller.showcase_round) || 0);
  }, [rate, priceSource, isPro, seller]);
  const setShowcase = useCallback(async (item, qty, price) => {
    if (!requireAccount()) return null;
    const adding = qty > 0 && !(item.showcase_qty > 0);
    if (adding && !isPro && showcase.length >= limits.showcase) { setPaywall('showcase'); return null; }
    if (price !== undefined && !isPro) { setPaywall('showcaseEdit'); return null; }
    const { product, hit, ...base } = item;
    return saveItem({ ...base, product, showcase_qty: Math.max(0, Math.min(qty, item.quantity)), ...(price !== undefined ? { showcase_price_clp: price } : {}) });
  }, [isPro, showcase, limits, saveItem, requireAccount]);
  // Vitrina pública (link para compartir): lo que ve quien abre el link. Se arma aquí y se guarda en el servidor
  // cada vez que cambia algo (cartas, cantidades, precios del día), solo si el link está activado.
  const showcaseSnapshot = useMemo(() => {
    const row = (p, sub) => ({ id: p.product_id, n: cardName(p), s: setTitle(p.set), num: p.number || '', sub: p.kind === 'card' ? subLabel(sub) : '' });
    const offer = showcase.slice(0, isPro ? 500 : limits.showcase).map(it => ({
      ...row(it.product, it.sub_type), q: Math.min(it.showcase_qty, it.quantity), p: showcasePrice(it), c: it.condition || '', l: it.language || '',
    }));
    const wants = wishlist.filter(w => w.product).slice(0, 500).map(w => ({ ...row(w.product, w.sub_type), p: wantPrice(w) }));
    const ownWants = isPro && (wishlist.some(w => w.offer_price_clp != null) || Number(seller.want_pct || 100) !== 100);
    return { v: 1, offer, wants, ownWants };
  }, [showcase, wishlist, showcasePrice, wantPrice, isPro, limits, seller.want_pct]);
  const lastSnapRef = useRef('');
  useEffect(() => {
    if (!user || !seller.showcase_public || !seller.showcase_slug) return;
    const json = JSON.stringify(showcaseSnapshot);
    if (json === lastSnapRef.current) return;
    const t = setTimeout(() => {
      backend.saveShowcaseSnapshot(showcaseSnapshot).then(() => { lastSnapRef.current = json; }).catch(e => {
        if (/PLAN_LIMIT/.test(e.message)) setPaywall('showcase');
      });
    }, 1500);
    return () => clearTimeout(t);
  }, [user, seller.showcase_public, seller.showcase_slug, showcaseSnapshot]);
  // Activa o apaga el link. El nombre se guarda en minúsculas; si ya lo usa otra persona, avisa.
  const publishShowcase = useCallback(async (on, slug) => {
    if (!requireAccount('Crea tu cuenta gratis para compartir tu vitrina.')) return false;
    const clean = String(slug || '').toLowerCase().trim();
    if (on && !/^[a-z0-9][a-z0-9_-]{2,29}$/.test(clean)) { notify('El nombre del link debe tener de 3 a 30 letras, números, guion o guion bajo'); return false; }
    try {
      if (on) await backend.saveShowcaseSnapshot(showcaseSnapshot);
      await backend.saveSeller({ showcase_slug: clean || null, showcase_public: !!on });
      lastSnapRef.current = on ? JSON.stringify(showcaseSnapshot) : '';
      setSellerState(x => ({ ...x, showcase_slug: clean, showcase_public: !!on }));
      return true;
    } catch (e) {
      notify(/duplicate|unique/i.test(e.message) ? 'Ese nombre de link ya lo usa otra persona. Prueba otro.' : friendlyError(e.message));
      return false;
    }
  }, [requireAccount, showcaseSnapshot, notify]);

  // Varias de una vez (respeta el límite del plan gratis). Devuelve cuántas quedaron en la vitrina.
  const addToShowcase = useCallback(async (list, qtyOf = it => 1) => {
    if (!requireAccount()) return 0;
    const room = isPro ? Infinity : limits.showcase - showcase.length;
    const todo = list.filter(it => !(it.showcase_qty > 0));
    const take = todo.slice(0, Math.max(0, room));
    // De a 6 a la vez: agregar 50 cartas toma segundos, no un minuto
    for (let i = 0; i < take.length; i += 6) {
      await Promise.all(take.slice(i, i + 6).map(it => {
        const { product, hit, ...base } = it;
        return saveItem({ ...base, product, showcase_qty: Math.max(1, Math.min(qtyOf(it), it.quantity)) });
      }));
    }
    if (todo.length > take.length) setPaywall('showcase');
    return take.length;
  }, [isPro, limits, showcase, saveItem, requireAccount]);


  const progressBySet = useMemo(() => {
    const m = new Map();
    for (const it of items) {
      const p = it.product; if (!p || !(it.quantity > 0) || p.group_id == null) continue;
      const e = m.get(p.group_id) || { cards: new Set(), variants: new Set(), valueClp: 0, sealed: 0 };
      // Una carta cuenta una vez aunque tengas varias versiones (normal, reverse, Poké Ball…)
      if (p.kind === 'card') { e.cards.add(cardKey(p)); e.variants.add(p.product_id + '|' + it.sub_type); }
      else if (it.sealed_status !== 'abierto') e.sealed += it.quantity;
      e.valueClp += it.quantity * valueOf(it);
      m.set(p.group_id, e);
    }
    return m;
  }, [items, valueOf]);

  const portfolio = useMemo(() => {
    let value = 0, cards = 0, sealed = 0, loosePaid = 0;
    for (const it of items) {
      if (!(it.quantity > 0) || !it.product) continue;
      value += it.quantity * valueOf(it);
      if (it.product.kind === 'card') cards += it.quantity; else if (it.sealed_status !== 'abierto') sealed += it.quantity;
      if (!it.purchase_id && it.price_paid_clp) loosePaid += it.quantity * it.price_paid_clp;
    }
    let sold = 0, soldLooseCost = 0, soldMonth = 0;
    const month = new Date().toISOString().slice(0, 7);
    for (const s of sales) {
      const net = (Number(s.price_clp) || 0) - (Number(s.fees_clp) || 0);
      sold += net;
      if (String(s.day).slice(0, 7) === month) soldMonth += net;
      if (!s.purchase_id && s.cost_clp) soldLooseCost += s.quantity * s.cost_clp;
    }
    const invested = purchases.reduce((a, p) => a + (Number(p.total_clp) || 0), 0) + loosePaid + soldLooseCost;
    const gain = value + sold - invested;
    return { value, invested, sold, soldMonth, cards, sealed, gain, gainPct: invested ? (gain / invested) * 100 : null };
  }, [items, purchases, sales, valueOf]);

  const value = {
    backend, user, guest, setGuest, accountPrompt, setAccountPrompt, requireAccount,
    fx, rate, recovery, setRecovery, defaultLang, setDefaultLang, priceSource, setPriceSource, priceOf, valueOf,
    sets, items, purchases, wishlist, sales, sellItem, sellLot, undoSale,
    openSealed, keepSealed, finishOpening, recordPurchase, opening, setOpening,
    showcase, showcasePrice, setShowcase, addToShowcase, seller, saveSeller, importItems, loading, error, toast, notify, reload,
    saveItem, deleteItem, adjust, plan, setPlan, isPro, limits, allow, paywall, setPaywall, openPaywall, refreshPlan,
    scanStatus, consumeScan, pdfStatus, pdfQuota, scanner, setScanner: openScanner, activePurchase, setActivePurchase, savePurchase, deletePurchase,
    toggleWish, setWishTarget, wantPrice, setWantPrice, showcaseSnapshot, publishShowcase, progressBySet, portfolio, pending,
    notifications, announcements, unread, markAllSeen, notifyPrefs, setNotifyPrefs,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
