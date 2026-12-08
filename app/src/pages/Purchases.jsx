import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { clp, fmtDate, pct, subLabel } from '../lib/format.js';
import { Empty, Segmented, Sheet } from '../components/ui.jsx';
import Sales from './Sales.jsx';
import PurchaseFlow from '../components/PurchaseFlow.jsx';
import { CardFace } from '../components/CardFace.jsx';
import { friendlyError } from '../lib/legal.js';
import { cardName, variantLabel } from '../lib/catalog.js';


export default function Purchases() {
  const { purchases, items, valueOf, savePurchase, deletePurchase, setActivePurchase, setOpening, notify, allow, isPro, limits, openPaywall } = useStore();
  const [params, setParams] = useSearchParams();
  const [form, setForm] = useState(null); // editar una compra
  const [flow, setFlow] = useState(() => !!params.get('nueva')); // compra guiada
  const [openId, setOpenId] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const nav = useNavigate();
  const view = params.get('ver') === 'ventas' ? 'ventas' : 'compras';
  const setView = v => setParams(v === 'ventas' ? { ver: 'ventas' } : {});

  const byPurchase = useMemo(() => {
    const m = new Map();
    for (const it of items) {
      if (!it.purchase_id || !(it.quantity > 0)) continue;
      const e = m.get(it.purchase_id) || { list: [], sealed: [], value: 0, count: 0 };
      if (it.product?.kind === 'sealed') e.sealed.push(it); else { e.list.push(it); e.count += it.quantity; }
      e.value += it.quantity * valueOf(it);
      m.set(it.purchase_id, e);
    }
    return m;
  }, [items, valueOf]);

  const totals = useMemo(() => {
    const paid = purchases.reduce((a, p) => a + (Number(p.total_clp) || 0), 0);
    const value = purchases.reduce((a, p) => a + (byPurchase.get(p.id)?.value || 0), 0);
    return { paid, value };
  }, [purchases, byPurchase]);

  const close = () => setForm(null);
  const closeFlow = () => { setFlow(false); if (params.get('nueva')) setParams({}); };
  // Al guardar la compra guiada: si abrió algo, a registrar sus cartas; si compró cartas sueltas, a las colecciones
  const flowDone = ({ purchase, opened }, { loose }) => {
    closeFlow();
    if (opened.length) {
      setOpening({ item: opened[0], groupId: opened[0].product?.group_id || null });
      setActivePurchase(purchase);
      notify(opened.length > 1 ? `Compra registrada. Partimos por el primero de ${opened.length} productos abiertos.` : 'Compra registrada. ¡A registrar lo que salió!');
      nav(`/abrir/${opened[0].id}`);
    } else if (loose) {
      setActivePurchase(purchase); notify('Compra registrada. Marca las cartas sueltas que compraste.'); nav('/sets');
    } else { notify('Compra registrada'); setOpenId(purchase.id); }
  };

  const submit = async e => {
    e.preventDefault();
    if (!form.total_clp) return notify('Ingresa cuánto pagaste');
    try {
      if (!form.id && !allow('purchases')) return;
      const saved = await savePurchase({ ...form, total_clp: Number(form.total_clp) });
      notify(form.id ? 'Compra actualizada' : 'Compra registrada');
      close();
      if (!form.id) { setActivePurchase(saved); nav('/sets'); }
    } catch (er) {
      if (/PLAN_LIMIT/.test(er.message)) { close(); openPaywall('purchases'); } else notify(friendlyError(er.message));
    }
  };

  return (
    <main className="page">
      <header className="page-head">
        <h1>Movimientos</h1>
        <Segmented label="Ver" value={view} onChange={setView} options={[['compras', 'Compras'], ['ventas', 'Ventas']]} />
      </header>

      {view === 'ventas' ? <Sales /> : (<>
      <div className="page-head">
        <p className="muted">Registra cada compra: elige los productos (con foto), decide si los abres o los guardas sellados y marca las cartas que salieron.</p>
        <button className="btn" onClick={() => allow('purchases') && setFlow(true)}>+ Nueva compra</button>
        {!isPro && <p className="muted small">Plan gratis: {purchases.length} de {limits.purchases} compras. <button className="link" onClick={() => openPaywall('purchases')}>Ilimitadas con Pro</button></p>}
      </div>

      {purchases.length > 0 && (isPro ? (
        <div className="value-strip">
          <div><span className="k">Gastado</span><span className="v">{clp(totals.paid)}</span></div>
          <div><span className="k">Vale hoy</span><span className="v">{clp(totals.value)}</span></div>
          <div><span className="k">Rinde</span><span className={'v ' + (totals.value >= totals.paid ? 'pos' : 'neg')}>{pct(totals.paid ? ((totals.value - totals.paid) / totals.paid) * 100 : null)}</span></div>
        </div>
      ) : (
        <>
          <div className="value-strip"><div><span className="k">Gastado en compras</span><span className="v">{clp(totals.paid)}</span></div><div><span className="k">Compras</span><span className="v">{purchases.length}</span></div></div>
          <button className="pro-teaser" onClick={() => openPaywall('profits')}>
            <span>¿Rindió cada compra? Mira cuánto vale lo que te salió y tu ganancia</span><span className="pro-pill">PRO</span>
          </button>
        </>
      ))}

      {purchases.length === 0 ? (
        <Empty title="Sin compras registradas">Cuando compres sobres o una caja, regístrala aquí y luego agrega las cartas que te salieron.</Empty>
      ) : (
        <ul className="purchase-list">
          {purchases.map(p => {
            const e = byPurchase.get(p.id);
            const value = e?.value || 0;
            const ratio = p.total_clp ? ((value - p.total_clp) / p.total_clp) * 100 : null;
            const isOpen = openId === p.id;
            return (
              <li key={p.id} className={'purchase' + (isOpen ? ' open' : '')}>
                <button className="purchase-row" onClick={() => setOpenId(isOpen ? null : p.id)} aria-expanded={isOpen}>
                  <span className="purchase-main">
                    <span className="purchase-title">{p.description || 'Compra'}</span>
                    <span className="muted small">{fmtDate(p.day)}{p.store ? ` · ${p.store}` : ''}{e?.sealed.length ? ` · ${e.sealed.reduce((a, x) => a + x.quantity, 0)} productos` : ''} · {e?.count || 0} cartas</span>
                  </span>
                  <span className="purchase-nums">
                    <span className="mono">{clp(p.total_clp)}</span>
                    {isPro ? <span className={'mono small ' + (value >= p.total_clp ? 'pos' : 'neg')}>{clp(value)} · {pct(ratio)}</span>
                      : <span className="pro-pill small-pill">PRO</span>}
                  </span>
                </button>
                {isOpen && (
                  <div className="purchase-detail">
                    {p.notes && <p className="muted small">{p.notes}</p>}
                    {e?.sealed.length > 0 && (
                      <ul className="mini-list sealed-mini">
                        {e.sealed.map(it => (
                          <li key={it.id}>
                            <span className="row gap"><CardFace product={it.product} size="xs" /><span>{it.quantity}× {it.product.name}</span></span>
                            <span className={'status-chip s-' + (it.sealed_status || 'sellado')}>{it.sealed_status === 'abierto' ? (it.cards_pending ? 'Abierto · por registrar' : 'Abierto') : it.sealed_status === 'pendiente' ? 'Por decidir' : 'Sellado'}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {e?.list.length ? (
                      <ul className="mini-list">
                        {[...e.list].sort((a, b) => valueOf(b) - valueOf(a)).map(it => (
                          <li key={it.id}><span>{it.quantity}× {cardName(it.product)}{variantLabel(it.product) ? ` (${variantLabel(it.product)})` : ''} <span className="muted small">{subLabel(it.sub_type)}</span></span>{isPro && <span className="mono small">{clp(valueOf(it) * it.quantity)}</span>}</li>
                        ))}
                      </ul>
                    ) : <p className="muted small">{e?.sealed.length ? 'Aún no registras cartas que salieron.' : 'Aún no asocias cartas a esta compra.'}</p>}
                    <div className="row gap wrap">
                      <button className="btn small" onClick={() => { setActivePurchase(p); nav('/sets'); }}>Agregar cartas que salieron</button>
                      <button className="btn small ghost" onClick={() => setForm({ ...p, total_clp: String(p.total_clp) })}>Editar</button>
                      {confirmDel === p.id ? (
                        <button className="btn small danger" onClick={async () => { await deletePurchase(p.id); setConfirmDel(null); notify('Compra eliminada'); }}>Confirmar eliminar</button>
                      ) : (
                        <button className="btn small ghost danger" onClick={() => setConfirmDel(p.id)}>Eliminar</button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      </>)}

      {flow && <PurchaseFlow onClose={closeFlow} onDone={flowDone} />}
      <Sheet open={!!form} onClose={close} title="Editar compra">
        {form && (
          <form className="form-grid" onSubmit={submit}>
            <label className="span2">Descripción
              <input id="pu-desc" required placeholder="Ej: Booster Bundle Surging Sparks" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </label>
            <label>Fecha
              <input id="pu-day" type="date" value={form.day} onChange={e => setForm({ ...form, day: e.target.value })} />
            </label>
            <label>Total pagado (CLP)
              <input id="pu-total" inputMode="numeric" required placeholder="45990" value={form.total_clp} onChange={e => setForm({ ...form, total_clp: e.target.value.replace(/\D/g, '') })} />
            </label>
            <label className="span2">Tienda o vendedor
              <input id="pu-store" placeholder="Ej: TCGMatch, tienda, feria" value={form.store} onChange={e => setForm({ ...form, store: e.target.value })} />
            </label>
            <label className="span2">Notas
              <input id="pu-notes" value={form.notes || ''} onChange={e => setForm({ ...form, notes: e.target.value })} />
            </label>
            <button className="btn span2" type="submit">Guardar cambios</button>
          </form>
        )}
      </Sheet>
    </main>
  );
}
