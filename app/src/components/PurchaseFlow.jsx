import { useEffect, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { clp, mainPrice } from '../lib/format.js';
import { setTitle } from '../lib/catalog.js';
import { CardFace } from './CardFace.jsx';
import { Sheet } from './ui.jsx';
import { friendlyError } from '../lib/legal.js';

const today = () => new Date().toISOString().slice(0, 10);
const digits = v => String(v || '').replace(/\D/g, '');
const STEPS = ['Datos', '¿Qué compraste?', '¿Qué haces?'];

// Compra guiada en 3 pasos:
// 1) fecha, tienda, total y comentario · 2) qué compraste (productos del catálogo con foto, uno propio o cartas sueltas)
// 3) por cada producto: abrir ahora, guardar sellado o decidir después (se puede dividir: 3 ETB → abro 1, guardo 2)
export default function PurchaseFlow({ onClose, onDone }) {
  const { backend, priceOf, recordPurchase, allow, notify, openPaywall } = useStore();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ day: today(), store: '', total_clp: '', notes: '' });
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [lines, setLines] = useState([]);
  const [loose, setLoose] = useState(false); // también compró cartas sueltas
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(() => backend.searchProducts(q.trim(), 'sealed').then(setFound).catch(() => setFound([])), 250);
    return () => clearTimeout(t);
  }, [q, backend]);

  const addLine = product => {
    setLines(l => (l.some(x => x.product.product_id === product.product_id) ? l.map(x => (x.product.product_id === product.product_id ? { ...x, quantity: x.quantity + 1, keep: x.keep + 1 } : x))
      : [...l, { product, quantity: 1, price: '', open: 0, keep: 1, later: 0 }]));
    setQ(''); setFound([]);
  };
  const addCustom = () => addLine({ product_id: 'c:' + Date.now(), custom: true, kind: 'sealed', name: q.trim().slice(0, 120), prices: [], image_url: null, group_id: null });
  const upd = (i, patch) => setLines(l => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const setQty = (i, n) => { const x = lines[i]; const q2 = Math.max(1, n); upd(i, { quantity: q2, open: Math.min(x.open, q2), later: Math.min(x.later, q2 - Math.min(x.open, q2)), keep: q2 - Math.min(x.open, q2) - Math.min(x.later, q2 - Math.min(x.open, q2)) }); };
  // Mover una unidad entre abrir / guardar / después (la suma siempre es la cantidad)
  const move = (i, key, d) => {
    const x = { ...lines[i] };
    if (d > 0) {
      const from = ['keep', 'later', 'open'].find(k => k !== key && x[k] > 0);
      if (!from) return; x[from]--; x[key]++;
    } else {
      if (x[key] <= 0) return; x[key]--; x[key === 'keep' ? 'later' : 'keep']++;
    }
    upd(i, x);
  };
  const all = (i, key) => upd(i, { open: 0, keep: 0, later: 0, [key]: lines[i].quantity });

  const linesTotal = lines.reduce((a, l) => a + (Number(l.price) || 0) * l.quantity, 0);
  const description = lines.length ? lines.map(l => `${l.quantity > 1 ? l.quantity + '× ' : ''}${l.product.name}`).join(', ').slice(0, 200) : (loose ? 'Cartas sueltas' : 'Compra');

  const save = async () => {
    if (!form.total_clp && linesTotal) setForm(f => ({ ...f, total_clp: String(linesTotal) }));
    const total = Number(form.total_clp) || linesTotal;
    if (!allow('purchases')) return;
    setBusy(true);
    try {
      const r = await recordPurchase({ day: form.day, store: form.store || null, total_clp: total, notes: form.notes || null, description }, lines);
      onDone(r, { loose });
    } catch (e) {
      if (/PLAN_LIMIT/.test(e.message)) { onClose(); openPaywall('purchases'); } else notify(friendlyError(e.message));
    }
    setBusy(false);
  };

  const canNext = step === 0 ? true : step === 1 ? (lines.length > 0 || loose) : true;

  return (
    <Sheet open onClose={onClose} title={`Nueva compra · ${step + 1} de 3`}>
      <ol className="flow-steps" aria-label="Pasos">
        {STEPS.map((t, i) => <li key={t} className={i === step ? 'on' : i < step ? 'done' : ''}>{t}</li>)}
      </ol>

      {step === 0 && (
        <div className="form-grid">
          <label>Fecha
            <input id="pu-day" type="date" value={form.day} onChange={e => setForm({ ...form, day: e.target.value })} />
          </label>
          <label>Total pagado (CLP)
            <input id="pu-total" inputMode="numeric" placeholder="Ej: 64990" value={form.total_clp} onChange={e => setForm({ ...form, total_clp: digits(e.target.value) })} />
          </label>
          <label className="span2">Tienda o vendedor
            <input id="pu-store" placeholder="Ej: TCGMatch, tienda, feria" value={form.store} onChange={e => setForm({ ...form, store: e.target.value })} />
          </label>
          <label className="span2">Comentario (opcional)
            <input id="pu-notes" placeholder="Ej: preventa, regalo de cumpleaños…" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
          </label>
        </div>
      )}

      {step === 1 && (
        <>
          <input id="pu-search" className="search" type="search" placeholder="Busca el producto: Elite Trainer Box, Booster Bundle…" value={q} onChange={e => setQ(e.target.value)} />
          {found.length > 0 && (
            <ul className="result-list found-list">
              {found.slice(0, 12).map(p => (
                <li key={p.product_id}>
                  <button className="result" onClick={() => addLine(p)}>
                    <CardFace product={p} size="xs" />
                    <span className="result-main"><span className="result-name">{p.name}</span><span className="muted small">{setTitle(p.set)}</span></span>
                    <span className="result-price"><span className="mono small">{clp(priceOf(p, mainPrice(p)?.sub_type).clp)}</span><span className="pick-dot">+</span></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {q.trim().length >= 3 && (
            <button className="btn ghost small" onClick={addCustom}>¿No está? Agregar “{q.trim().slice(0, 40)}” como producto propio</button>
          )}

          {lines.length > 0 && (
            <ul className="buy-lines">
              {lines.map((l, i) => (
                <li key={l.product.product_id}>
                  <CardFace product={l.product} size="xs" />
                  <div className="buy-line-main">
                    <strong>{l.product.name}</strong>
                    <span className="muted small">{l.product.custom ? 'Producto propio' : setTitle(l.product.set)}{!l.product.custom ? ` · mercado ${clp(priceOf(l.product, mainPrice(l.product)?.sub_type).clp)}` : ''}</span>
                    <div className="row gap wrap">
                      <div className="stepper small-stepper">
                        <button type="button" disabled={l.quantity <= 1} onClick={() => setQty(i, l.quantity - 1)} aria-label="Uno menos">−</button>
                        <span className="mono">{l.quantity}</span>
                        <button type="button" onClick={() => setQty(i, l.quantity + 1)} aria-label="Uno más">+</button>
                      </div>
                      <label className="inline-price">Pagaste c/u
                        <input id={'pl-' + i} inputMode="numeric" placeholder="$" value={l.price} onChange={e => upd(i, { price: digits(e.target.value) })} />
                      </label>
                    </div>
                  </div>
                  <button className="icon-btn" aria-label={`Quitar ${l.product.name}`} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))}>✕</button>
                </li>
              ))}
            </ul>
          )}
          <label className="check">
            <input id="pu-loose" type="checkbox" checked={loose} onChange={e => setLoose(e.target.checked)} />
            <span>También compré <strong>cartas sueltas</strong> (al terminar te llevo a marcarlas)</span>
          </label>
          {linesTotal > 0 && Number(form.total_clp) > 0 && linesTotal !== Number(form.total_clp) && (
            <p className="muted small">La suma de los productos ({clp(linesTotal)}) es distinta del total pagado ({clp(Number(form.total_clp))}). Está bien si incluye envío o cartas sueltas.</p>
          )}
        </>
      )}

      {step === 2 && (
        lines.length === 0 ? <p className="muted">Solo cartas sueltas: al guardar te llevo a las colecciones para marcarlas.</p> : (
          <ul className="decide-list">
            {lines.map((l, i) => (
              <li key={l.product.product_id}>
                <div className="row gap">
                  <CardFace product={l.product} size="xs" />
                  <strong className="decide-name">{l.quantity > 1 ? `${l.quantity}× ` : ''}{l.product.name}</strong>
                </div>
                {l.quantity === 1 ? (
                  <div className="decide-one" role="radiogroup" aria-label={`Qué haces con ${l.product.name}`}>
                    {[['open', 'Abrir ahora', 'Registra las cartas que salgan'], ['keep', 'Guardar sellado', 'Va a Mi colección → Sellados'], ['later', 'Decidir después', 'Queda pendiente en Sellados']].map(([k, t, d]) => (
                      <button key={k} role="radio" aria-checked={l[k] === 1} className={'decide-opt' + (l[k] === 1 ? ' on' : '')} onClick={() => all(i, k)}>
                        <strong>{t}</strong><span className="small">{d}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="decide-split">
                    {[['open', 'Abrir ahora'], ['keep', 'Guardar sellado'], ['later', 'Decidir después']].map(([k, t]) => (
                      <div key={k} className="decide-row">
                        <span>{t}</span>
                        <div className="stepper small-stepper">
                          <button type="button" disabled={l[k] <= 0} onClick={() => move(i, k, -1)} aria-label={`${t}: uno menos`}>−</button>
                          <span className="mono">{l[k]}</span>
                          <button type="button" disabled={l[k] >= l.quantity} onClick={() => move(i, k, 1)} aria-label={`${t}: uno más`}>+</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )
      )}

      <div className="sheet-cta row gap">
        {step > 0 && <button className="btn ghost" onClick={() => setStep(step - 1)}>Atrás</button>}
        {step < 2
          ? <button className="btn pw-cta" disabled={!canNext} onClick={() => setStep(step + 1)}>Siguiente</button>
          : <button className="btn pw-cta" disabled={busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar compra'}</button>}
      </div>
    </Sheet>
  );
}
