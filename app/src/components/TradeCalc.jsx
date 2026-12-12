import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { backend } from '../lib/backend.js';
import { clp, mainPrice, subLabel } from '../lib/format.js';
import { cardName, setTitle } from '../lib/catalog.js';
import { CardFace } from './CardFace.jsx';
import { Sheet } from './ui.jsx';

const digits = v => String(v || '').replace(/\D/g, '');

// Calculadora de cambio: lo que das (de tu vitrina) contra lo que recibes (cualquier carta del catálogo),
// con plata de por medio si hace falta. Dice si el cambio está parejo o quién pone la diferencia.
export default function TradeCalc({ onClose }) {
  const { showcase, showcasePrice, priceOf } = useStore();
  const [give, setGive] = useState({});   // id del registro → copias
  const [get, setGet] = useState([]);     // [{ key, product, sub, qty, price }]
  const [cashGive, setCashGive] = useState('');
  const [cashGet, setCashGet] = useState('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);

  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return undefined; }
    const t = setTimeout(() => backend.searchProducts(q.trim(), 'card').then(r => setFound(r.filter(p => p.kind === 'card').slice(0, 12))).catch(() => setFound([])), 300);
    return () => clearTimeout(t);
  }, [q]);

  const gives = showcase.filter(it => give[it.id] > 0);
  const giveTotal = gives.reduce((a, it) => a + showcasePrice(it) * give[it.id], 0) + (Number(cashGive) || 0);
  const getTotal = get.reduce((a, x) => a + (Number(x.price) || 0) * x.qty, 0) + (Number(cashGet) || 0);
  const diff = giveTotal - getTotal;

  const addGet = p => {
    const sub = mainPrice(p)?.sub_type || 'Normal';
    const key = p.product_id + '|' + sub;
    setGet(l => (l.some(x => x.key === key) ? l.map(x => (x.key === key ? { ...x, qty: x.qty + 1 } : x)) : [...l, { key, product: p, sub, qty: 1, price: String(Math.round(priceOf(p, sub).clp || 0)) }]));
    setQ(''); setFound([]);
  };
  const verdict = useMemo(() => {
    if (!giveTotal && !getTotal) return { text: 'Elige lo que das y lo que recibes', tone: '' };
    const tol = Math.max(1000, Math.max(giveTotal, getTotal) * 0.05); // ±5 % se considera parejo
    if (Math.abs(diff) <= tol) return { text: 'Cambio parejo', tone: 'pos' };
    return diff > 0
      ? { text: `Das ${clp(diff)} más: te deberían compensar esa diferencia`, tone: 'neg' }
      : { text: `Recibes ${clp(-diff)} más: te tocaría poner esa diferencia`, tone: 'warn' };
  }, [giveTotal, getTotal, diff]);

  return (
    <Sheet open onClose={onClose} title="Calculadora de cambio">
      <div className={'trade-verdict ' + verdict.tone} role="status" aria-live="polite">
        <div><span className="k">Doy</span><span className="mono">{clp(giveTotal)}</span></div>
        <strong>{verdict.text}</strong>
        <div><span className="k">Recibo</span><span className="mono">{clp(getTotal)}</span></div>
      </div>

      <h3 className="trade-h">Doy (de mi vitrina)</h3>
      {showcase.length === 0 ? <p className="muted small">Agrega cartas a tu vitrina para usarlas aquí.</p> : (
        <ul className="trade-list">
          {showcase.map(it => {
            const n = give[it.id] || 0;
            return (
              <li key={it.id} className={n ? 'on' : ''}>
                <CardFace product={it.product} size="xs" subType={it.sub_type} />
                <span className="trade-main"><strong>{cardName(it.product)}</strong><span className="muted small">{subLabel(it.sub_type)} · {clp(showcasePrice(it))} c/u</span></span>
                <span className="stepper small-stepper">
                  <button type="button" disabled={!n} onClick={() => setGive(g => ({ ...g, [it.id]: n - 1 }))} aria-label="Una menos">−</button>
                  <span className="mono">{n}</span>
                  <button type="button" disabled={n >= Math.min(it.showcase_qty, it.quantity)} onClick={() => setGive(g => ({ ...g, [it.id]: n + 1 }))} aria-label="Una más">+</button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <label className="inline-price">Más plata que doy (CLP)
        <input id="tc-cash-give" inputMode="numeric" placeholder="0" value={cashGive} onChange={e => setCashGive(digits(e.target.value))} />
      </label>

      <h3 className="trade-h">Recibo</h3>
      <input id="tc-search" className="search" type="search" placeholder="Busca la carta que te ofrecen (ej. Umbreon PRE)" value={q} onChange={e => setQ(e.target.value)} />
      {found.length > 0 && (
        <ul className="result-list">
          {found.map(p => (
            <li key={p.product_id}>
              <button className="result" onClick={() => addGet(p)}>
                <CardFace product={p} size="xs" />
                <span className="result-main"><span className="result-name">{cardName(p)}</span><span className="muted small">{setTitle(p.set)} · {p.number}</span></span>
                <span className="mono small">{clp(priceOf(p, mainPrice(p)?.sub_type).clp || 0)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {get.length > 0 && (
        <ul className="trade-list">
          {get.map(x => (
            <li key={x.key} className="on">
              <CardFace product={x.product} size="xs" subType={x.sub} />
              <span className="trade-main">
                <strong>{cardName(x.product)}{x.qty > 1 ? ` ×${x.qty}` : ''}</strong>
                <label className="inline-price">Vale c/u
                  <input id={'tc-p-' + x.key} inputMode="numeric" value={x.price} onChange={e => setGet(l => l.map(y => (y.key === x.key ? { ...y, price: digits(e.target.value) } : y)))} />
                </label>
              </span>
              <button className="icon-btn" aria-label="Quitar" onClick={() => setGet(l => l.filter(y => y.key !== x.key))}>✕</button>
            </li>
          ))}
        </ul>
      )}
      <label className="inline-price">Más plata que recibo (CLP)
        <input id="tc-cash-get" inputMode="numeric" placeholder="0" value={cashGet} onChange={e => setCashGet(digits(e.target.value))} />
      </label>
      <p className="muted small">Lo que das se calcula con los precios de tu vitrina; lo que recibes, con el precio de referencia (puedes cambiarlo). Diferencias de hasta 5 % se consideran parejas.</p>
    </Sheet>
  );
}
