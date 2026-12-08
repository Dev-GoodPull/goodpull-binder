import { useMemo, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { clp, subLabel } from '../lib/format.js';
import { cardName, setTitle, variantLabel } from '../lib/catalog.js';
import { CardFace } from './CardFace.jsx';
import { Segmented, Sheet } from './ui.jsx';
import { friendlyError } from '../lib/legal.js';

const today = () => new Date().toISOString().slice(0, 10);
const digits = v => String(v || '').replace(/\D/g, '');
const label = it => (it.product.kind === 'sealed' ? it.product.name : `${cardName(it.product)}${variantLabel(it.product) ? ` · ${variantLabel(it.product)}` : ''}`);

// Reparte un total entre las líneas según su valor de mercado (lo que sobra por redondeo va a la última)
function split(total, weights) {
  const sum = weights.reduce((a, w) => a + w, 0);
  const out = weights.map(w => Math.floor(sum ? (total * w) / sum : total / weights.length));
  out[out.length - 1] += total - out.reduce((a, x) => a + x, 0);
  return out;
}

// Nueva venta: buscas entre tus cartas y sellados (con foto), eliges una o varias (lote),
// pones el precio por ítem o el total del lote (te sugerimos el de mercado) y ves el resumen.
// preset: registros (o { item, quantity, price }) ya elegidos · extra: datos que van a cada venta (ej. fromShowcase)
export default function SellSheet({ preset = [], onClose, extra = {} }) {
  const { items, valueOf, sellLot, notify, isPro, allow, openPaywall } = useStore();
  const [step, setStep] = useState(preset.length ? 'price' : 'pick');
  const [q, setQ] = useState('');
  const [lines, setLines] = useState(() => preset.map(p => (p.item
    ? { item: p.item, quantity: p.quantity || 1, price: String(Math.round(p.price ?? valueOf(p.item))) }
    : { item: p, quantity: 1, price: String(Math.round(valueOf(p))) })));
  const [mode, setMode] = useState('each');
  const [total, setTotal] = useState('');
  const [fees, setFees] = useState('');
  const [day, setDay] = useState(today());
  const [channel, setChannel] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  // Lo que puedes vender: tus cartas y sellados (no los productos ya abiertos)
  const sellable = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter(it => it.quantity > 0 && it.product && it.sealed_status !== 'abierto')
      .filter(it => !s || label(it).toLowerCase().includes(s) || String(it.product.number || '').includes(s) || setTitle(it.product.set).toLowerCase().includes(s))
      .sort((a, b) => valueOf(b) - valueOf(a)).slice(0, 60);
  }, [items, q, valueOf]);

  const toggle = it => setLines(l => (l.some(x => x.item.id === it.id) ? l.filter(x => x.item.id !== it.id) : [...l, { item: it, quantity: 1, price: String(Math.round(valueOf(it))) }]));
  const market = lines.reduce((a, l) => a + valueOf(l.item) * l.quantity, 0);
  const prices = mode === 'lot' ? split(Number(total) || 0, lines.map(l => valueOf(l.item) * l.quantity || 1)) : lines.map(l => (Number(l.price) || 0) * l.quantity);
  const received = prices.reduce((a, x) => a + x, 0);
  const feeParts = split(Number(fees) || 0, prices.map(p => p || 1));

  const confirm = async () => {
    if (!lines.length) return;
    if (!received) return notify(mode === 'lot' ? 'Ingresa el total que recibiste' : 'Ingresa el precio de venta');
    if (!allow('sales')) return;
    setBusy(true);
    try {
      const r = await sellLot(lines.map((l, i) => ({ item: l.item, quantity: l.quantity, price_clp: prices[i], fees_clp: feeParts[i] })), { ...extra, day, channel: channel || null });
      setDone(r); setStep('done');
    } catch (e) {
      if (/PLAN_LIMIT/.test(e.message)) { onClose(); openPaywall('sales'); } else notify(friendlyError(e.message));
    }
    setBusy(false);
  };

  return (
    <Sheet open onClose={onClose} title={step === 'done' ? 'Venta registrada' : 'Nueva venta'}>
      {step === 'pick' && (
        <>
          <input id="sell-search" className="search" type="search" placeholder="Busca entre tus cartas y sellados" value={q} onChange={e => setQ(e.target.value)} autoFocus />
          {sellable.length === 0 ? <p className="muted">{items.length ? 'No encontramos eso en tu colección.' : 'Aún no tienes cartas ni sellados para vender.'}</p> : (
            <ul className="result-list">
              {sellable.map(it => {
                const on = lines.some(l => l.item.id === it.id);
                return (
                  <li key={it.id}>
                    <button className={'result pickable' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggle(it)}>
                      <CardFace product={it.product} size="xs" subType={it.sub_type} />
                      <span className="result-main">
                        <span className="result-name">{label(it)}</span>
                        <span className="muted small">{it.product.custom ? 'Producto propio' : setTitle(it.product.set)}{it.product.number ? ` · ${it.product.number}` : ''}{it.product.kind === 'card' ? ` · ${subLabel(it.sub_type)}` : ''} · tienes {it.quantity}</span>
                      </span>
                      <span className="result-price"><span className="mono small">{clp(valueOf(it))}</span><span className={'pick-dot' + (on ? ' on' : '')} aria-hidden="true">{on ? '✓' : '+'}</span></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="sheet-cta">
            <button className="btn pw-cta" disabled={!lines.length} onClick={() => setStep('price')}>
              {lines.length ? `Continuar con ${lines.length} ${lines.length === 1 ? 'ítem' : 'ítems'}` : 'Elige lo que vendiste'}
            </button>
          </div>
        </>
      )}

      {step === 'price' && (
        <>
          {lines.length > 1 && <Segmented label="Precio" value={mode} onChange={setMode} options={[['each', 'Precio por ítem'], ['lot', 'Total del lote']]} />}
          <ul className="sell-lines">
            {lines.map((l, i) => (
              <li key={l.item.id}>
                <CardFace product={l.item.product} size="xs" subType={l.item.sub_type} />
                <div className="sell-line-main">
                  <strong>{label(l.item)}</strong>
                  <span className="muted small">Mercado hoy {clp(valueOf(l.item))} c/u{l.item.price_paid_clp ? ` · te costó ${clp(l.item.price_paid_clp)}` : ''}</span>
                  <div className="row gap wrap">
                    {l.item.quantity > 1 && (
                      <div className="stepper small-stepper">
                        <button type="button" disabled={l.quantity <= 1} onClick={() => setLines(ls => ls.map((x, j) => (j === i ? { ...x, quantity: x.quantity - 1 } : x)))} aria-label="Una menos">−</button>
                        <span className="mono">{l.quantity}</span>
                        <button type="button" disabled={l.quantity >= l.item.quantity} onClick={() => setLines(ls => ls.map((x, j) => (j === i ? { ...x, quantity: x.quantity + 1 } : x)))} aria-label="Una más">+</button>
                      </div>
                    )}
                    {mode === 'each' ? (
                      <label className="inline-price">Precio c/u
                        <input id={'sl-' + i} inputMode="numeric" value={l.price} onChange={e => setLines(ls => ls.map((x, j) => (j === i ? { ...x, price: digits(e.target.value) } : x)))} />
                      </label>
                    ) : <span className="mono small">≈ {clp(prices[i])}</span>}
                  </div>
                </div>
                {!preset.length && <button className="icon-btn" aria-label="Quitar" onClick={() => setLines(ls => ls.filter((_, j) => j !== i))}>✕</button>}
              </li>
            ))}
          </ul>
          <div className="form-grid">
            {mode === 'lot' && (
              <label className="span2">Total recibido por el lote (CLP)
                <input id="sl-total" inputMode="numeric" placeholder={String(Math.round(market))} value={total} onChange={e => setTotal(digits(e.target.value))} />
              </label>
            )}
            <label>Comisión y envío
              <input id="sl-fees" inputMode="numeric" placeholder="0" value={fees} onChange={e => setFees(digits(e.target.value))} />
            </label>
            <label>Fecha
              <input id="sl-day" type="date" value={day} onChange={e => setDay(e.target.value)} />
            </label>
            <label className="span2">Dónde vendiste
              <input id="sl-channel" placeholder="Ej: TCGMatch, Marketplace, en persona" value={channel} onChange={e => setChannel(e.target.value)} />
            </label>
          </div>
          <p className="muted small">Valor de mercado de todo: {clp(market)}{mode === 'lot' ? '. El total se reparte según el valor de cada ítem.' : ''}</p>
          <div className="sheet-cta row gap">
            {!preset.length && <button className="btn ghost" onClick={() => setStep('pick')}>Atrás</button>}
            <button className="btn pw-cta" disabled={busy} onClick={confirm}>{busy ? 'Guardando…' : `Confirmar venta · ${clp(received - (Number(fees) || 0))}`}</button>
          </div>
        </>
      )}

      {step === 'done' && done && (
        <div className="sale-done">
          <span className="sale-done-burst" aria-hidden="true">$</span>
          <p className="sale-done-big">Vendiste por {clp(done.received)}</p>
          {isPro ? (
            done.profit != null
              ? <p className={'sale-done-gain ' + (done.profit >= 0 ? 'pos' : 'neg')}>Ganancia {done.profit >= 0 ? '+' : ''}{clp(done.profit)}</p>
              : <p className="muted small">Ganancia: registra lo que pagaste para calcularla.</p>
          ) : (
            <button className="pro-teaser" onClick={() => { onClose(); openPaywall('profits'); }}><span>Mira la ganancia de cada venta</span><span className="pro-pill">PRO</span></button>
          )}
          <button className="btn pw-cta" onClick={onClose}>Listo</button>
        </div>
      )}
    </Sheet>
  );
}
