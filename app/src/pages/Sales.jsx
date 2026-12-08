import { useMemo, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { clp, fmtDate, pct, subLabel } from '../lib/format.js';
import { CardFace } from '../components/CardFace.jsx';
import { Empty } from '../components/ui.jsx';
import SellSheet from '../components/SellSheet.jsx';
import { cardName, variantLabel, setTitle } from '../lib/catalog.js';

// Cartas y productos vendidos: cuánto recibiste y cuánto ganaste
export default function Sales() {
  const { sales, undoSale, notify, isPro, openPaywall, allow, limits } = useStore();
  const [openId, setOpenId] = useState(null);
  const [selling, setSelling] = useState(false);
  const newSale = <button className="btn" onClick={() => allow('sales') && setSelling(true)}>+ Nueva venta</button>;
  const sheet = selling && <SellSheet onClose={() => setSelling(false)} />;
  const [confirm, setConfirm] = useState(null);

  const rows = useMemo(() => sales.filter(s => s.product).map(s => {
    const net = (Number(s.price_clp) || 0) - (Number(s.fees_clp) || 0);
    const cost = s.cost_clp != null ? s.cost_clp * s.quantity : null;
    const market = s.market_clp != null ? s.market_clp * s.quantity : null;
    return { ...s, net, cost, market, profit: cost != null ? net - cost : null };
  }), [sales]);

  const totals = useMemo(() => {
    const net = rows.reduce((a, r) => a + r.net, 0);
    const withCost = rows.filter(r => r.cost != null);
    const profit = withCost.reduce((a, r) => a + r.profit, 0);
    const cost = withCost.reduce((a, r) => a + r.cost, 0);
    const units = rows.reduce((a, r) => a + r.quantity, 0);
    return { net, profit, cost, units, withCost: withCost.length };
  }, [rows]);

  // Ganancia por mes (últimos 12 meses con ventas), solo Pro
  const months = useMemo(() => {
    const m = new Map();
    for (const r of rows) {
      const k = String(r.day).slice(0, 7);
      const e = m.get(k) || { net: 0, profit: 0 };
      e.net += r.net; if (r.profit != null) e.profit += r.profit;
      m.set(k, e);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-12);
  }, [rows]);

  if (!rows.length) {
    return (
      <>
        <Empty title="Aún no registras ventas" action={newSale}>
          Toca “Nueva venta”, busca la carta o el sellado que vendiste (puedes elegir varios) y pon el precio. Sale de tu colección y queda registrado aquí.
        </Empty>
        {sheet}
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        {newSale}
        {!isPro && <p className="muted small">Plan gratis: {sales.length} de {limits.sales} ventas. <button className="link" onClick={() => openPaywall('sales')}>Ilimitadas con Pro</button></p>}
      </div>
      <div className="value-strip">
        <div><span className="k">Recibido</span><span className="v">{clp(totals.net)}</span><span className="k-sub">{totals.units} unidades</span></div>
        {isPro && <div><span className="k">Ganancia</span><span className={'v ' + (totals.profit >= 0 ? 'pos' : 'neg')}>{totals.withCost ? clp(totals.profit) : '—'}</span>
          <span className="k-sub">{totals.withCost ? pct(totals.cost ? (totals.profit / totals.cost) * 100 : null) : 'sin costos'}</span></div>}
        <div><span className="k">Ventas</span><span className="v">{rows.length}</span></div>
      </div>
      {isPro ? (
        <>
          {months.length > 0 && <MonthBars months={months} />}
          <p className="muted small hint">La ganancia se calcula en las ventas donde registraste lo que pagaste por la carta. Las cartas que salieron de una compra cuentan en el rendimiento de esa compra.</p>
        </>
      ) : (
        <button className="pro-teaser" onClick={() => openPaywall('profits')}>
          <span>Ganancia de cada venta y gráfico por mes</span><span className="pro-pill">PRO</span>
        </button>
      )}

      <ul className="purchase-list">
        {rows.map(r => {
          const isOpen = openId === r.id;
          return (
            <li key={r.id} className={'purchase' + (isOpen ? ' open' : '')}>
              <button className="purchase-row sale-row" onClick={() => setOpenId(isOpen ? null : r.id)} aria-expanded={isOpen}>
                <CardFace product={r.product} size="xs" subType={r.sub_type} />
                <span className="purchase-main">
                  <span className="purchase-title">{r.quantity > 1 ? `${r.quantity}× ` : ''}{r.product.kind === 'sealed' ? r.product.name : cardName(r.product)}{variantLabel(r.product) ? ` · ${variantLabel(r.product)}` : ''}</span>
                  <span className="muted small">{fmtDate(r.day)}{r.product.custom ? '' : ` · ${setTitle(r.product.set)}`}{r.product.number ? ` ${r.product.number}` : ''}{r.channel ? ` · ${r.channel}` : ''}</span>
                </span>
                <span className="purchase-nums">
                  <span className="mono">{clp(r.net)}</span>
                  {isPro && r.profit != null && <span className={'mono small ' + (r.profit >= 0 ? 'pos' : 'neg')}>{r.profit >= 0 ? '+' : ''}{clp(r.profit)}</span>}
                </span>
              </button>
              {isOpen && (
                <div className="purchase-detail">
                  <dl className="kv">
                    <dt>Variante</dt><dd>{subLabel(r.sub_type)} · {r.condition} · {r.language}{r.graded ? ` · ${r.graded}` : ''}</dd>
                    <dt>Precio de venta</dt><dd>{clp(r.price_clp)}</dd>
                    {r.fees_clp > 0 && (<><dt>Comisión y envío</dt><dd>−{clp(r.fees_clp)}</dd></>)}
                    <dt>Te costó</dt><dd>{r.cost != null ? clp(r.cost) : r.purchase_id ? 'Salió de una compra' : 'No registrado'}</dd>
                    {isPro && r.profit != null && (<><dt>Ganancia</dt><dd className={r.profit >= 0 ? 'pos' : 'neg'}>{clp(r.profit)}</dd></>)}
                    {r.market != null && (<><dt>Mercado al vender</dt><dd>{clp(r.market)} <span className="muted small">({r.net >= r.market ? 'vendiste sobre mercado' : 'bajo mercado'})</span></dd></>)}
                    {r.notes && (<><dt>Notas</dt><dd>{r.notes}</dd></>)}
                  </dl>
                  {confirm === r.id ? (
                    <div className="row gap wrap">
                      <button className="btn small danger" onClick={async () => { await undoSale(r); setConfirm(null); notify('Venta anulada: volvió a tu colección'); }}>Sí, anular venta</button>
                      <button className="btn small ghost" onClick={() => setConfirm(null)}>Cancelar</button>
                    </div>
                  ) : (
                    <button className="btn small ghost danger" onClick={() => setConfirm(r.id)}>Anular venta</button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {sheet}
    </>
  );
}

// Gráfico de barras: recibido y ganancia por mes
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function MonthBars({ months }) {
  const max = Math.max(1, ...months.map(([, e]) => Math.max(e.net, Math.abs(e.profit))));
  return (
    <figure className="month-bars" aria-label="Ventas y ganancia por mes">
      <div className="mb-grid">
        {months.map(([k, e]) => (
          <div className="mb-col" key={k} title={`${k}: recibido ${clp(e.net)}, ganancia ${clp(e.profit)}`}>
            <div className="mb-bars">
              <span className="mb-net" style={{ height: `${(e.net / max) * 100}%` }} />
              <span className={'mb-profit' + (e.profit < 0 ? ' neg' : '')} style={{ height: `${(Math.abs(e.profit) / max) * 100}%` }} />
            </div>
            <span className="mb-label">{MES[Number(k.slice(5, 7)) - 1]}</span>
          </div>
        ))}
      </div>
      <figcaption className="row gap small"><span className="mb-key net" /> Recibido <span className="mb-key profit" /> Ganancia</figcaption>
    </figure>
  );
}
