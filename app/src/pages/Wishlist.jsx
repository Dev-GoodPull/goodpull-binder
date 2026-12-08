import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { clp, subLabel, tcgmatchUrl } from '../lib/format.js';
import { CardFace } from '../components/CardFace.jsx';
import ProductSheet from '../components/ProductSheet.jsx';
import { Empty, Sheet } from '../components/ui.jsx';
import { cardName, variantLabel, setTitle } from '../lib/catalog.js';

// Lista de deseos (pestaña de Mi colección)
export default function Wishlist() {
  const { wishlist, priceOf, toggleWish, isPro, openPaywall, setWishTarget, notify, notifyPrefs } = useStore();
  const [open, setOpen] = useState(null);
  const [alertFor, setAlertFor] = useState(null); // deseo al que se le pone precio objetivo
  const [target, setTarget] = useState('');
  const editAlert = w => {
    if (!isPro) { openPaywall('priceAlerts'); return; }
    setAlertFor(w); setTarget(w.target_price_clp ? String(w.target_price_clp) : '');
  };
  const saveAlert = async e => {
    e.preventDefault();
    const v = target ? Math.min(1e9, Number(target)) : null;
    try { await setWishTarget(alertFor, v); notify(v ? `Te avisaremos cuando cueste ${clp(v)} o menos` : 'Alerta quitada'); setAlertFor(null); }
    catch { notify('No se pudo guardar. Revisa tu conexión.'); }
  };
  const list = wishlist.filter(w => w.product);
  const total = list.reduce((a, w) => a + (priceOf(w.product, w.sub_type).clp || 0), 0);

  return (
    <>
      <p className="muted small">Cartas y productos que buscas, con su precio de hoy. Agrégalos con el ♥ en la ficha de cada carta. Con 🔔 te avisamos cuando llegan al precio que quieres pagar.</p>
      {list.length === 0 ? (
        <Empty title="Tu lista está vacía" action={<Link className="btn" to="/sets">Explorar colecciones</Link>} />
      ) : (
        <>
          <p className="mono">Total para conseguir todo: {clp(total)}</p>
          <ul className="result-list">
            {list.map(w => (
              <li key={w.product_id + w.sub_type}>
                <div className="result">
                  <button className="result-hit" onClick={() => setOpen(w.product)}>
                    <CardFace product={w.product} size="xs" />
                    <span className="result-main">
                      <span className="result-name">{cardName(w.product)}{variantLabel(w.product) ? ` · ${variantLabel(w.product)}` : ''}</span>
                      <span className="muted small">{setTitle(w.product.set)} · {w.product.number ? w.product.number + ' · ' : ''}{subLabel(w.sub_type)}</span>
                    </span>
                    <span className="result-price">
                      <span className="mono small">{clp(priceOf(w.product, w.sub_type).clp || 0)}</span>
                      {w.target_price_clp ? <span className="alert-chip">🔔 {clp(w.target_price_clp)}</span> : null}
                    </span>
                  </button>
                  <button className={'icon-btn' + (w.target_price_clp ? ' on' : '')} aria-label="Alerta de precio" onClick={() => editAlert(w)}>🔔</button>
                  <a className="btn small ghost" href={tcgmatchUrl(w.product)} target="_blank" rel="noreferrer" aria-label={`Buscar ${w.product.name} en TCGMatch`}>Comprar</a>
                  <button className="icon-btn" aria-label="Quitar de deseos" onClick={() => toggleWish(w.product, w.sub_type)}>✕</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {open && <ProductSheet key={open.product_id} product={open} onClose={() => setOpen(null)} />}
      <Sheet open={!!alertFor} onClose={() => setAlertFor(null)} title="Alerta de precio">
        {alertFor && (
          <form className="form-grid" onSubmit={saveAlert}>
            <p className="span2">{cardName(alertFor.product)} · hoy {clp(priceOf(alertFor.product, alertFor.sub_type).clp || 0)}</p>
            <label className="span2">Avísame cuando cueste (CLP) o menos
              <input id="wl-target" inputMode="numeric" placeholder="Ej: 50000" value={target} onChange={e => setTarget(e.target.value.replace(/\D/g, ''))} />
            </label>
            {!notifyPrefs.notify_price && <p className="span2 small error">Tienes las alertas de precio desactivadas. Actívalas en Cuenta → Notificaciones.</p>}
            <p className="muted small span2">Revisamos los precios una vez al día y te avisamos con una notificación.</p>
            <button className="btn span2" type="submit">{target ? 'Guardar alerta' : 'Quitar alerta'}</button>
          </form>
        )}
      </Sheet>
    </>
  );
}
