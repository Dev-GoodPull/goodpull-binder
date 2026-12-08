import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { CONDITIONS, LANGUAGES, clp, fmtDate, sortedPrices, subLabel, tcgmatchUrl, tcgplayerUrl, usd } from '../lib/format.js';
import { cardName, cardVariants, variantLabel, setTitle, altName } from '../lib/catalog.js';
import { CardFace } from './CardFace.jsx';
import { Sheet, Sparkline } from './ui.jsx';
import { friendlyError } from '../lib/legal.js';
import { tap } from '../lib/haptics.js';

const LANG_NAME = Object.fromEntries(LANGUAGES);

// Ficha de una carta o producto sellado: precios, tus copias y opciones
export default function ProductSheet({ product, members, onClose }) {
  const { items, rate, priceOf, valueOf, defaultLang, adjust, saveItem, deleteItem, purchases, wishlist, toggleWish, activePurchase, backend, notify, sellItem, allow, isPro, openPaywall, openSealed, setShowcase } = useStore();
  const nav = useNavigate();
  const [opts, setOpts] = useState({ condition: 'NM', language: product?.set?.language === 'JP' ? 'JP' : defaultLang, purchase_id: activePurchase?.id || '', price_paid_clp: '' });
  const [editing, setEditing] = useState(null);
  const [selling, setSelling] = useState(null);
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);

  // Una carta puede tener varias versiones: impresiones (Normal, Reverse, Holo) y productos aparte (Poké Ball, Master Ball…)
  const group = useMemo(() => (members?.length ? members : [product]), [members, product]);
  const prices = useMemo(() => sortedPrices(product), [product]);
  const variants = useMemo(() => cardVariants(group), [group]);
  const ids = new Set(group.map(p => p.product_id));
  const mine = items.filter(x => ids.has(x.product_id) && x.quantity > 0);
  const main = prices[0]?.sub_type || 'Normal';

  useEffect(() => {
    if (!product) return;
    if (!isPro) { setHistory([]); return; }
    backend.priceHistory(product.product_id, main).then(setHistory).catch(() => setHistory([]));
  }, [product, main, backend, isPro]);

  if (!product) return null;
  const sealed = product.kind === 'sealed';

  const change = async (v, d) => {
    setBusy(true);
    try {
      await adjust({ ...v.product }, v.sub, d, d > 0 ? {
        condition: opts.condition, language: opts.language,
        purchase_id: opts.purchase_id || null,
        price_paid_clp: opts.price_paid_clp ? Number(opts.price_paid_clp) : null,
        ...(sealed ? { sealed_status: 'sellado' } : {}),
      } : {});
      if (d > 0) tap();
    } catch (e) { notify(friendlyError(e.message)); }
    setBusy(false);
  };

  const clRows = (product.prices_cl || []).filter(r => r.market_clp)
    .sort((a, b) => (a.language === opts.language ? -1 : b.language === opts.language ? 1 : a.language.localeCompare(b.language)));
  const headline = priceOf(product, main, opts.language);

  const count = v => mine.filter(x => x.product_id === v.product.product_id && x.sub_type === v.sub).reduce((a, x) => a + x.quantity, 0);
  const wished = v => wishlist.some(w => w.product_id === v.product.product_id && w.sub_type === v.sub);
  const itemLabel = it => { const p = group.find(g => g.product_id === it.product_id); const vl = variantLabel(p); return vl ? `${vl} · ${subLabel(it.sub_type)}` : subLabel(it.sub_type); };
  const set = product.set;

  return (
    <Sheet open onClose={onClose} title={cardName(product)}>
      <div className="ps-top">
        <CardFace product={product} size="lg" subType={mine[0]?.sub_type || main} owned={mine.length > 0} tilt />
        <div className="ps-meta">
          <p className="eyebrow">{set ? setTitle(set) : ''}{set?.language ? ` · ${set.language}` : ''}</p>
          <h3 className="ps-name">{sealed ? product.name : cardName(product)}</h3>
          {!sealed && altName(product) && <p className="muted small alt-name">{altName(product)}</p>}
          {!sealed && <p className="mono muted">{product.number} · {product.rarity}</p>}
          <p className="ps-price">{clp(headline.clp)}</p>
          <p className="muted small">
            {headline.from === 'tcgmatch' ? `Precio Chile · TCGMatch (${LANG_NAME[opts.language] || opts.language})` : headline.from ? `TCGplayer ${usd(prices[0]?.market_usd)} × dólar` : 'Sin precio'}
            {!sealed ? ` · ${subLabel(main)}` : ''}
          </p>
          <div className="row gap wrap">
            <a className="link small" href={tcgmatchUrl(product, opts.language)} target="_blank" rel="noreferrer">TCGMatch ↗</a>
            <a className="link small" href={tcgplayerUrl(product)} target="_blank" rel="noreferrer">TCGplayer ↗</a>
          </div>
        </div>
      </div>

      {!sealed && (
        <div className="lang-pick">
          <span className="sec-label">Idioma de tu copia</span>
          <div className="seg" role="group" aria-label="Idioma">
            {['EN', 'ES', 'JP', 'PT'].map(l => (
              <button key={l} className={opts.language === l ? 'on' : ''} aria-pressed={opts.language === l} onClick={() => setOpts({ ...opts, language: l })}>{l}</button>
            ))}
          </div>
        </div>
      )}

      <h4 className="sec-label">{sealed ? 'Tus unidades' : `Versiones de esta carta (${variants.length})`}</h4>
      <ul className="variants">
        {variants.map(v => {
          const pr = priceOf(v.product, v.sub, opts.language).clp;
          const n = count(v);
          return (
            <li key={v.product.product_id + '|' + v.sub}>
              <div className="v-info">
                <strong>{sealed ? subLabel(v.sub) : v.label}</strong>
                <span className="muted small">{pr != null ? clp(pr) : 'Sin precio'}{n ? ` · tienes ${n}` : ''}</span>
              </div>
              <button className={'wish' + (wished(v) ? ' on' : '')} onClick={() => toggleWish(v.product, v.sub)}
                aria-label={wished(v) ? `Quitar ${v.label} de deseos` : `Agregar ${v.label} a deseos`} aria-pressed={wished(v)}>♥</button>
              <div className="stepper">
                <button disabled={busy || !n} onClick={() => change(v, -1)} aria-label={`Quitar una ${v.label}`}>−</button>
                <span className="mono">{n}</span>
                <button disabled={busy} onClick={() => change(v, 1)} aria-label={`Agregar una ${v.label}`}>+</button>
              </div>
            </li>
          );
        })}
      </ul>

      <details className="add-opts">
        <summary>Opciones al agregar: {opts.condition} · {opts.language}{opts.purchase_id ? ' · con compra' : ''}</summary>
        <div className="form-grid">
          <label>Estado
            <select id="ps-cond" value={opts.condition} onChange={e => setOpts({ ...opts, condition: e.target.value })}>
              {CONDITIONS.map(([v, l]) => <option key={v} value={v}>{v} · {l}</option>)}
            </select>
          </label>
          <label>Idioma
            <select id="ps-lang" value={opts.language} onChange={e => setOpts({ ...opts, language: e.target.value })}>
              {LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="span2">¿De qué compra salió?
            <select id="ps-purchase" value={opts.purchase_id} onChange={e => setOpts({ ...opts, purchase_id: e.target.value })}>
              <option value="">Ninguna (carta suelta o regalo)</option>
              {purchases.map(p => <option key={p.id} value={p.id}>{fmtDate(p.day)} · {p.description || p.store}</option>)}
            </select>
          </label>
          {!opts.purchase_id && (
            <label className="span2">Precio pagado por unidad (CLP, opcional)
              <input id="ps-paid" inputMode="numeric" value={opts.price_paid_clp} placeholder="Ej: 15000"
                onChange={e => setOpts({ ...opts, price_paid_clp: e.target.value.replace(/\D/g, '') })} />
            </label>
          )}
        </div>
      </details>

      <div className="ref-prices">
        <p className="sec-label">Precios de referencia</p>
        <div className="ref-scroll">
          <table>
            <thead><tr><th scope="col">Mercado</th><th scope="col">Precio · rango</th></tr></thead>
            <tbody>
              {clRows.map(r => (
                <tr key={r.language} className={r.language === opts.language ? 'cur' : ''}>
                  <th scope="row">Chile · {LANG_NAME[r.language] || r.language}</th>
                  <td className="mono"><span className="strong">{clp(r.market_clp)}</span>
                    {r.min_clp && r.max_clp ? <small>{clp(r.min_clp)} – {clp(r.max_clp)}</small> : null}</td>
                </tr>
              ))}
              <tr className={clRows.some(r => r.language === opts.language) ? '' : 'cur'}>
                <th scope="row">TCGplayer · EE.UU.</th>
                <td className="mono"><span className="strong">{prices[0]?.market_usd != null ? clp(prices[0].market_usd * rate) : '—'}</span>
                  <small>{usd(prices[0]?.market_usd)} × dólar</small></td>
              </tr>
            </tbody>
          </table>
        </div>
        {!clRows.length && <p className="muted small">Aún no hay precio Chile para esta carta. Se usa TCGplayer convertido a pesos.</p>}
        {clRows[0]?.updated_on && <p className="muted small">Chile actualizado el {fmtDate(clRows[0].updated_on)}.</p>}
      </div>

      {history.length > 1 && (
        <div className="ps-hist">
          <Sparkline points={history.map(h => ({ y: Number(h.market_usd) }))} />
          <p className="muted small">Precio desde {fmtDate(history[0].day)}</p>
        </div>
      )}
      {!isPro && product.kind === 'card' && (
        <button className="pro-teaser" onClick={() => openPaywall('history')}>
          <span>Historial de precio de esta carta</span><span className="pro-pill">PRO</span>
        </button>
      )}


      {mine.length > 0 && (
        <>
          <h4 className="sec-label">Detalle de lo que tienes</h4>
          <ul className="copies">
            {mine.map(it => (
              <li key={it.id}>
                <button className="copy-row" onClick={() => { setSelling(null); setEditing(editing?.id === it.id ? null : { ...it }); }}>
                  <span>{it.quantity}× {itemLabel(it)} · {it.condition} · {it.language}{it.graded ? ` · ${it.graded}` : ''}</span>
                  <span className="mono">{clp(valueOf(it) * it.quantity)}</span>
                </button>
                {it.sealed_status !== 'abierto' && (
                  <button className={'vitrina-toggle' + (it.showcase_qty > 0 ? ' on' : '')} aria-pressed={it.showcase_qty > 0}
                    onClick={async () => {
                      try {
                        const r = await setShowcase(it, it.showcase_qty > 0 ? 0 : 1);
                        if (r) notify(r.showcase_qty > 0 ? 'En tu vitrina (Mi colección → Vitrina)' : 'Quitada de la vitrina');
                      } catch (e) { notify(friendlyError(e.message)); }
                    }}>
                    {it.showcase_qty > 0 ? `✓ En vitrina${it.showcase_qty > 1 ? ` (${it.showcase_qty})` : ''}` : '+ Poner en vitrina'}
                  </button>
                )}
                {editing?.id === it.id && (
                  <div className="copy-edit">
                    <label>Precio propio por unidad (CLP)
                      <input id={'mp-' + it.id} inputMode="numeric" placeholder="Ej: precio TCGMatch" value={editing.manual_price_clp ?? ''}
                        onChange={e => setEditing({ ...editing, manual_price_clp: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null })} />
                    </label>
                    <label>Graduación
                      <input id={'gr-' + it.id} placeholder="Ej: PSA 10" value={editing.graded ?? ''} onChange={e => setEditing({ ...editing, graded: e.target.value || null })} />
                    </label>
                    {sealed && (
                      <label>Estado del producto
                        <select id={'ss-' + it.id} value={editing.sealed_status || 'sellado'} onChange={e => setEditing({ ...editing, sealed_status: e.target.value })}>
                          <option value="sellado">Sellado</option><option value="pendiente">Por decidir</option><option value="abierto">Abierto</option>
                        </select>
                      </label>
                    )}
                    <label>Notas
                      <input id={'nt-' + it.id} value={editing.notes ?? ''} onChange={e => setEditing({ ...editing, notes: e.target.value || null })} />
                    </label>
                    <div className="row gap wrap">
                      <button className="btn" onClick={async () => { await saveItem(editing); setEditing(null); notify('Guardado'); }}>Guardar</button>
                      <button className="btn ghost" onClick={() => {
                        if (!allow('sales')) return;
                        setEditing(null);
                        setSelling({ id: it.id, quantity: 1, price_clp: String(Math.round(valueOf(it))), fees_clp: '', day: new Date().toISOString().slice(0, 10), channel: '', buyer: '', notes: '' });
                      }}>Vender</button>
                      {sealed && it.sealed_status !== 'abierto' && (
                        <button className="btn ghost" onClick={async () => { const o = await openSealed(it, 1); onClose(); nav(`/abrir/${o.id}`); }}>Abrir uno</button>
                      )}
                      <button className="btn ghost danger" onClick={async () => { await deleteItem(it.id); setEditing(null); notify('Eliminado'); }}>Eliminar</button>
                    </div>
                  </div>
                )}
                {selling?.id === it.id && (
                  <form className="copy-edit sell-form" onSubmit={async e => {
                    e.preventDefault();
                    if (!selling.price_clp) return notify('Ingresa en cuánto la vendiste');
                    try {
                      await sellItem(it, { ...selling, quantity: Number(selling.quantity) || 1, price_clp: Number(selling.price_clp), fees_clp: Number(selling.fees_clp) || 0 });
                      setSelling(null); notify('Venta registrada');
                    } catch (er) {
                      if (/PLAN_LIMIT/.test(er.message)) { setSelling(null); openPaywall('sales'); } else notify(friendlyError(er.message));
                    }
                  }}>
                    <p className="sec-label">Registrar venta</p>
                    <div className="form-grid">
                      {it.quantity > 1 && (
                        <label>Unidades
                          <input id={'sq-' + it.id} type="number" min="1" max={it.quantity} value={selling.quantity} onChange={e => setSelling({ ...selling, quantity: e.target.value })} />
                        </label>
                      )}
                      <label className={it.quantity > 1 ? '' : 'span2'}>Total recibido (CLP)
                        <input id={'sp-' + it.id} inputMode="numeric" required value={selling.price_clp} onChange={e => setSelling({ ...selling, price_clp: e.target.value.replace(/\D/g, '') })} />
                      </label>
                      <label>Comisión y envío
                        <input id={'sf-' + it.id} inputMode="numeric" placeholder="0" value={selling.fees_clp} onChange={e => setSelling({ ...selling, fees_clp: e.target.value.replace(/\D/g, '') })} />
                      </label>
                      <label>Fecha
                        <input id={'sd-' + it.id} type="date" value={selling.day} onChange={e => setSelling({ ...selling, day: e.target.value })} />
                      </label>
                      <label className="span2">Dónde la vendiste
                        <input id={'sc-' + it.id} placeholder="Ej: TCGMatch, Marketplace, en persona" value={selling.channel} onChange={e => setSelling({ ...selling, channel: e.target.value })} />
                      </label>
                    </div>
                    <p className="muted small">Valor de mercado hoy: {clp(valueOf(it))} por unidad{it.price_paid_clp ? ` · te costó ${clp(it.price_paid_clp)}` : ''}.</p>
                    <a className="link small" href="https://tcgmatch.cl" target="_blank" rel="noreferrer">¿Aún no la vendes? Publícala en TCGMatch ↗</a>
                    <div className="row gap">
                      <button className="btn" type="submit">Confirmar venta</button>
                      <button className="btn ghost" type="button" onClick={() => setSelling(null)}>Cancelar</button>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
