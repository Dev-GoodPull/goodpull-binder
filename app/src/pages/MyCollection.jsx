import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { clp, fmtDate, loadPref, pct, savePref, subLabel } from '../lib/format.js';
import { cardName, setTitle, variantLabel } from '../lib/catalog.js';
import { CardFace } from '../components/CardFace.jsx';
import ProductSheet from '../components/ProductSheet.jsx';
import SellSheet from '../components/SellSheet.jsx';
import { Chip, ChipRow, Empty, Segmented, Sheet } from '../components/ui.jsx';
import Wishlist from './Wishlist.jsx';
import Showcase from './Showcase.jsx';
import { friendlyError } from '../lib/legal.js';

const TABS = [['cartas', 'Cartas'], ['sellados', 'Sellados'], ['vitrina', 'Vitrina'], ['deseos', 'Deseos']];

// Mi colección: todas tus cartas (ordenables por valor, nombre, set o fecha, y las repetidas), tus sellados,
// tu vitrina (vendo / cambio, en PDF) y tus deseos
export default function MyCollection() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'cartas';
  const { wishlist, showcase } = useStore();
  return (
    <main className="page">
      <header className="page-head">
        <h1>Mi colección</h1>
        <Segmented label="Sección" value={tab} onChange={v => setParams(v === 'cartas' ? {} : { tab: v })}
          options={TABS.map(([k, l]) => [k, k === 'deseos' && wishlist.length ? `${l} (${wishlist.length})` : k === 'vitrina' && showcase.length ? `${l} (${showcase.length})` : l])} />
      </header>
      {tab === 'cartas' && <Cards />}
      {tab === 'sellados' && <Sealed />}
      {tab === 'vitrina' && <Showcase />}
      {tab === 'deseos' && <Wishlist />}
    </main>
  );
}

// ----- Cartas -----
const SORTS = [['value', 'Valor'], ['name', 'Nombre'], ['set', 'Set'], ['date', 'Fecha']];
function Cards() {
  const { items, valueOf, sets } = useStore();
  const [sort, setSortState] = useState(() => loadPref('gp-mi-sort', 'value'));
  const setSort = v => { setSortState(v); savePref('gp-mi-sort', v); };
  const [dupes, setDupes] = useState(false);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);

  // Una fila por carta y versión (sumando estados e idiomas)
  const rows = useMemo(() => {
    const m = new Map();
    for (const it of items) {
      if (!(it.quantity > 0) || it.product?.kind !== 'card') continue;
      const k = it.product_id + '|' + it.sub_type;
      const e = m.get(k) || { key: k, product: it.product, sub: it.sub_type, qty: 0, value: 0, date: '' };
      e.qty += it.quantity; e.value += it.quantity * valueOf(it);
      if (String(it.created_at || '') > e.date) e.date = String(it.created_at || '');
      m.set(k, e);
    }
    return [...m.values()];
  }, [items, valueOf]);
  const setDate = useMemo(() => new Map(sets.map(s => [s.group_id, s.published_on || ''])), [sets]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    let l = rows.filter(r => (!dupes || r.qty > 1) && (!s || cardName(r.product).toLowerCase().includes(s) || setTitle(r.product.set).toLowerCase().includes(s) || String(r.product.number || '').includes(s)));
    const by = {
      value: (a, b) => b.value / b.qty - a.value / a.qty,
      name: (a, b) => cardName(a.product).localeCompare(cardName(b.product), 'es'),
      set: (a, b) => String(setDate.get(b.product.group_id)).localeCompare(String(setDate.get(a.product.group_id))) || (a.product.number_sort ?? 0) - (b.product.number_sort ?? 0),
      date: (a, b) => b.date.localeCompare(a.date),
    }[sort];
    return [...l].sort(by);
  }, [rows, dupes, q, sort, setDate]);

  const total = rows.reduce((a, r) => a + r.value, 0);
  const units = rows.reduce((a, r) => a + r.qty, 0);
  const extra = rows.reduce((a, r) => a + Math.max(0, r.qty - 1), 0);

  if (!rows.length) return <Empty title="Aún no tienes cartas" action={<Link className="btn" to="/sets">Elegir una colección</Link>}>Entra a una colección y toca el + en cada carta que te salga.</Empty>;

  return (
    <>
      <div className="value-strip">
        <div><span className="k">Cartas</span><span className="v">{units.toLocaleString('es-CL')}</span></div>
        <div><span className="k">Valor</span><span className="v">{clp(total)}</span></div>
        <div><span className="k">Repetidas</span><span className="v">{extra}</span></div>
      </div>
      <input id="mi-search" className="search" type="search" placeholder="Buscar en tus cartas" value={q} onChange={e => setQ(e.target.value)} />
      <ChipRow label="Orden y filtros">
        <Chip on={!dupes} onClick={() => setDupes(false)}>Todas</Chip>
        <Chip on={dupes} onClick={() => setDupes(true)}>Repetidas</Chip>
        <span className="chip-sep" aria-hidden="true" />
        <span className="chip-label">Orden</span>
        {SORTS.map(([k, l]) => <Chip key={k} on={sort === k} onClick={() => setSort(k)}>{l}</Chip>)}
      </ChipRow>
      {dupes && shown.length > 0 && <p className="muted small">Tienes {extra} cartas repetidas: buenas para cambiar o vender.</p>}
      {shown.length === 0 ? <Empty title={dupes ? 'Sin repetidas' : 'Sin resultados'}>{dupes ? 'Cuando tengas más de una copia de una carta, aparece aquí.' : 'Prueba con otro nombre.'}</Empty> : (
        <ul className="result-list">
          {shown.map(r => (
            <li key={r.key}>
              <button className="result" onClick={() => setOpen(r.product)}>
                <CardFace product={r.product} size="xs" subType={r.sub} />
                <span className="result-main">
                  <span className="result-name">{cardName(r.product)}{variantLabel(r.product) ? ` · ${variantLabel(r.product)}` : ''}</span>
                  <span className="muted small">{setTitle(r.product.set)} · {r.product.number} · {subLabel(r.sub)}</span>
                </span>
                <span className="result-price">
                  <span className="mono small">{clp(r.value / r.qty)}</span>
                  {r.qty > 1 && <span className={'qty-chip' + (dupes ? ' hot' : '')}>×{r.qty}{dupes ? ` · ${r.qty - 1} rep.` : ''}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <ProductSheet key={open.product_id} product={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// ----- Sellados -----
const SSORT = [['date', 'Fecha'], ['value', 'Valor'], ['gain', 'Ganancia']];
function Sealed() {
  const { items, purchases, valueOf, openSealed, keepSealed, notify, priceOf } = useStore();
  const nav = useNavigate();
  const [sort, setSort] = useState('date');
  const [selling, setSelling] = useState(null);
  const [opening, setOpeningAsk] = useState(null); // { item, qty }
  const [busy, setBusy] = useState(false);
  const dayOf = useMemo(() => new Map(purchases.map(p => [p.id, p.day])), [purchases]);

  const rows = useMemo(() => items.filter(it => it.quantity > 0 && it.product?.kind === 'sealed').map(it => {
    const paid = it.price_paid_clp != null ? it.price_paid_clp * it.quantity : null;
    const value = valueOf(it) * it.quantity;
    return { it, paid, value, gain: paid != null ? value - paid : null, gainPct: paid ? ((value - paid) / paid) * 100 : null, day: dayOf.get(it.purchase_id) || String(it.created_at || '').slice(0, 10) };
  }), [items, valueOf, dayOf]);

  const keep = rows.filter(r => r.it.sealed_status !== 'abierto' && r.it.sealed_status !== 'pendiente');
  const later = rows.filter(r => r.it.sealed_status === 'pendiente');
  const opened = rows.filter(r => r.it.sealed_status === 'abierto').sort((a, b) => String(b.it.opened_at).localeCompare(String(a.it.opened_at)));
  const by = { date: (a, b) => String(b.day).localeCompare(String(a.day)), value: (a, b) => b.value - a.value, gain: (a, b) => (b.gainPct ?? -1e9) - (a.gainPct ?? -1e9) }[sort];
  const live = [...later, ...keep];
  const paid = live.reduce((a, r) => a + (r.paid || 0), 0);
  const value = live.reduce((a, r) => a + r.value, 0);
  const valueKnown = live.filter(r => r.paid != null).reduce((a, r) => a + r.value, 0);
  const gain = valueKnown - paid;

  const doOpen = async (it, qty) => {
    setBusy(true);
    try { const o = await openSealed(it, qty); setOpeningAsk(null); nav(`/abrir/${o.id}`); } catch (e) { notify(friendlyError(e.message)); }
    setBusy(false);
  };
  const askOpen = it => (it.quantity > 1 ? setOpeningAsk({ item: it, qty: 1 }) : doOpen(it, 1));

  if (!rows.length) {
    return (
      <Empty title="Aún no tienes sellados" action={<Link className="btn" to="/compras?nueva=1">+ Nueva compra</Link>}>
        Registra una compra, elige el producto (Elite Trainer Box, Booster Bundle…) y marca “Guardar sellado”.
      </Empty>
    );
  }

  const Row = ({ r, pending }) => (
    <li className="sealed-row">
      <div className="sealed-top">
        <CardFace product={r.it.product} size="xs" />
        <div className="sealed-main">
          <strong>{r.it.quantity > 1 ? `${r.it.quantity}× ` : ''}{r.it.product.name}</strong>
          <span className="muted small">{r.it.product.custom ? 'Producto propio' : setTitle(r.it.product.set)}{r.day ? ` · ${fmtDate(r.day)}` : ''}</span>
        </div>
        {pending && <span className="status-chip s-pendiente">Por decidir</span>}
      </div>
      <dl className="sealed-nums">
        <div><dt>Pagaste</dt><dd>{r.paid != null ? clp(r.paid) : '—'}</dd></div>
        <div><dt>Vale hoy</dt><dd>{clp(r.value)}</dd></div>
        <div><dt>Ganancia</dt><dd className={r.gain == null ? '' : r.gain >= 0 ? 'pos' : 'neg'}>{r.gainPct != null ? pct(r.gainPct) : '—'}</dd></div>
      </dl>
      <div className="row gap wrap">
        <button className="btn small" disabled={busy} onClick={() => askOpen(r.it)}>Abrir</button>
        {pending && <button className="btn small ghost" onClick={async () => { await keepSealed(r.it); notify('Guardado sellado'); }}>Guardar sellado</button>}
        <button className="btn small ghost" onClick={() => setSelling(r.it)}>Vender</button>
      </div>
    </li>
  );

  return (
    <>
      <div className="value-strip">
        <div><span className="k">Pagaste</span><span className="v">{clp(paid)}</span></div>
        <div><span className="k">Vale hoy</span><span className="v">{clp(value)}</span></div>
        <div><span className="k">Ganancia</span><span className={'v ' + (gain >= 0 ? 'pos' : 'neg')}>{paid ? `${gain >= 0 ? '+' : ''}${clp(gain)}` : '—'}</span></div>
      </div>
      {live.some(r => r.paid == null) && <p className="muted small strip-note">La ganancia considera solo los productos donde registraste lo que pagaste.</p>}
      <div className="row gap wrap">
        <Link className="btn small" to="/compras?nueva=1">+ Nueva compra</Link>
      </div>

      {later.length > 0 && (
        <section>
          <div className="sec-head"><h2>Por decidir</h2><span className="muted small">{later.length}</span></div>
          <ul className="sealed-list">{later.map(r => <Row key={r.it.id} r={r} pending />)}</ul>
        </section>
      )}

      {keep.length > 0 && (
        <section>
          <div className="sec-head"><h2>Sellados</h2>
            <ChipRow label="Orden">{SSORT.map(([k, l]) => <Chip key={k} on={sort === k} onClick={() => setSort(k)}>{l}</Chip>)}</ChipRow>
          </div>
          <ul className="sealed-list">{[...keep].sort(by).map(r => <Row key={r.it.id} r={r} />)}</ul>
        </section>
      )}

      {opened.length > 0 && (
        <section>
          <div className="sec-head"><h2>Abiertos</h2><span className="muted small">{opened.length}</span></div>
          <ul className="result-list">
            {opened.map(r => {
              const hit = r.it.hit;
              return (
                <li key={r.it.id}>
                  <Link className="result opened-row" to={`/abrir/${r.it.id}${r.it.cards_pending ? '' : '?paso=hit'}`}>
                    <CardFace product={r.it.product} size="xs" />
                    <span className="result-main">
                      <span className="result-name">{r.it.quantity > 1 ? `${r.it.quantity}× ` : ''}{r.it.product.name}</span>
                      <span className="muted small">{r.it.opened_at ? `Abierto el ${fmtDate(r.it.opened_at)}` : 'Abierto'}{hit ? ` · Good pull: ${cardName(hit)}` : ''}</span>
                    </span>
                    {r.it.cards_pending ? <span className="status-chip s-abierto">Cartas por registrar</span>
                      : hit ? <span className="hit-mini"><CardFace product={hit} size="xs" subType={r.it.hit_sub_type} /><span className="mono small">{clp(priceOf(hit, r.it.hit_sub_type).clp)}</span></span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {selling && <SellSheet preset={[selling]} onClose={() => setSelling(null)} />}
      <Sheet open={!!opening} onClose={() => setOpeningAsk(null)} title="Abrir producto">
        {opening && (
          <div className="open-ask">
            <p>Tienes <strong>{opening.item.quantity}× {opening.item.product.name}</strong>. ¿Cuántos abres ahora?</p>
            <div className="stepper">
              <button disabled={opening.qty <= 1} onClick={() => setOpeningAsk({ ...opening, qty: opening.qty - 1 })} aria-label="Uno menos">−</button>
              <span className="mono">{opening.qty}</span>
              <button disabled={opening.qty >= opening.item.quantity} onClick={() => setOpeningAsk({ ...opening, qty: opening.qty + 1 })} aria-label="Uno más">+</button>
            </div>
            <p className="muted small">Lo que pagaste sigue contando como invertido; lo que abras deja de sumar como sellado y registras las cartas que salgan.</p>
            <button className="btn pw-cta" disabled={busy} onClick={() => doOpen(opening.item, opening.qty)}>Abrir {opening.qty} y registrar cartas</button>
          </div>
        )}
      </Sheet>
    </>
  );
}
