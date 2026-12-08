import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { cardNumber, clp, mainPrice } from '../lib/format.js';
import { cardName, cardVariants, groupCards, setTitle } from '../lib/catalog.js';
import { CardFace } from '../components/CardFace.jsx';
import HitCard from '../components/HitCard.jsx';
import { Empty, RarityDot } from '../components/ui.jsx';
import { friendlyError } from '../lib/legal.js';
import { tap } from '../lib/haptics.js';

// Abrir un producto sellado: lista simple del set para tocar carta por carta (con deshacer),
// y al terminar, elegir la mejor carta ("¡Good pull!") para guardarla y compartirla.
export default function OpenPacks() {
  const { itemId } = useParams();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const { items, sets, backend, adjust, priceOf, notify, finishOpening, setOpening, opening, setActivePurchase, purchases, loading } = useStore();
  const item = items.find(i => i.id === itemId);
  const product = item?.product;
  const [groupId, setGroupId] = useState(null);
  const [products, setProducts] = useState(null);
  const [q, setQ] = useState('');
  const [added, setAdded] = useState([]); // lo agregado en esta sesión (para deshacer y elegir el hit)
  const [pick, setPick] = useState(null);
  const [setQuery, setSetQuery] = useState('');
  const step = params.get('paso') === 'hit' || (item && !item.cards_pending) ? 'hit' : 'list';

  // El set del producto (si es un producto propio, el usuario lo elige)
  useEffect(() => { if (product?.group_id && !groupId) setGroupId(product.group_id); }, [product, groupId]);
  useEffect(() => {
    if (!groupId) return;
    setProducts(null);
    backend.getSetProducts(groupId).then(setProducts).catch(e => notify(friendlyError(e.message)));
  }, [groupId, backend, notify]);
  // Mientras estás aquí, lo que agregas queda en la compra del producto
  useEffect(() => {
    if (!item || !item.cards_pending) return;
    if (opening?.item.id !== item.id) setOpening({ item, groupId: product?.group_id || null });
    const pu = purchases.find(p => p.id === item.purchase_id);
    if (pu) setActivePurchase(pu);
  }, [item, opening, setOpening, product, purchases, setActivePurchase]);

  const set = sets.find(s => s.group_id === groupId);
  const withSet = useMemo(() => (products || []).map(p => ({ ...p, set: set && { name: set.name, name_es: set.name_es, language: set.language, abbreviation: set.abbreviation, dex: set.dex } })), [products, set]);
  const cards = useMemo(() => groupCards(withSet), [withSet]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return cards;
    return cards.filter(c => cardName(c.base).toLowerCase().includes(s) || String(c.base.number || '').toLowerCase().startsWith(s.replace(/^0+/, '')) || String(c.base.number || '').includes(s));
  }, [cards, q]);

  // Candidatas a mejor carta: lo agregado ahora + lo que ya quedó registrado en esta compra/apertura
  const candidates = useMemo(() => {
    if (!item) return [];
    const since = item.opened_at ? new Date(item.opened_at).getTime() - 5000 : 0;
    const m = new Map();
    for (const it of items) {
      const p = it.product;
      if (!p || p.kind !== 'card' || !(it.quantity > 0)) continue;
      if (item.purchase_id ? it.purchase_id !== item.purchase_id : (!it.created_at || new Date(it.created_at).getTime() < since)) continue;
      if (product?.group_id && p.group_id !== product.group_id && p.group_id !== groupId) continue;
      m.set(p.product_id + '|' + it.sub_type, { product: p, sub: it.sub_type, value: priceOf(p, it.sub_type).clp || 0 });
    }
    for (const a of added) if (!m.has(a.product.product_id + '|' + a.sub)) m.set(a.product.product_id + '|' + a.sub, { product: a.product, sub: a.sub, value: priceOf(a.product, a.sub).clp || 0 });
    return [...m.values()].sort((a, b) => b.value - a.value);
  }, [items, item, added, product, groupId, priceOf]);
  const count = useMemo(() => candidates.length, [candidates]);
  useEffect(() => { if (step === 'hit' && !pick && candidates[0]) setPick(candidates[0]); }, [step, pick, candidates]);

  if (!item) {
    return <main className="page">{loading ? <p className="muted">Cargando…</p> : <Empty title="No encontramos ese producto" action={<Link className="btn" to="/mi?tab=sellados">Ir a mis sellados</Link>} />}</main>;
  }

  const add = async c => {
    const v = cardVariants(c.members)[0];
    try {
      await adjust(v.product, v.sub, 1, item.purchase_id ? { purchase_id: item.purchase_id } : {});
      tap();
      setAdded(l => [{ key: Date.now() + Math.random(), product: v.product, sub: v.sub }, ...l]);
    } catch (e) { notify(friendlyError(e.message)); }
  };
  const undo = async () => {
    const last = added[0]; if (!last) return;
    try {
      await adjust(last.product, last.sub, -1, item.purchase_id ? { purchase_id: item.purchase_id } : {});
      setAdded(l => l.slice(1));
      notify(`Quitada: ${cardName(last.product)}`);
    } catch (e) { notify(friendlyError(e.message)); }
  };
  const finish = async () => {
    try {
      await finishOpening(item, pick);
      notify(pick ? '¡Good pull guardado!' : 'Listo, producto registrado');
      if (!pick) nav('/mi?tab=sellados');
    } catch (e) { notify(friendlyError(e.message)); }
  };

  // ----- Paso 2: la mejor carta -----
  if (step === 'hit') {
    const saved = !item.cards_pending && item.hit;
    const shown = saved ? { product: item.hit, sub: item.hit_sub_type, value: priceOf(item.hit, item.hit_sub_type).clp || 0 } : pick;
    return (
      <main className="page">
        <Link to="/mi?tab=sellados" className="back">← Mis sellados</Link>
        {shown ? <HitCard hit={shown.product} sub={shown.sub} product={product} valueClp={shown.value} /> : (
          <Empty title={item.cards_pending ? 'No registraste cartas' : 'Sin mejor carta guardada'}>
            {item.cards_pending ? 'Vuelve a la lista para agregar lo que te salió, o termina sin elegir.' : 'Este producto ya está registrado.'}
          </Empty>
        )}
        {item.cards_pending && (
          <>
            {candidates.length > 1 && (
              <section>
                <div className="sec-head"><h2>¿Cuál fue tu mejor carta?</h2><span className="muted small">{candidates.length} cartas</span></div>
                <div className="top-strip">
                  {candidates.slice(0, 20).map(c => (
                    <button key={c.product.product_id + c.sub} className={'top-card' + (pick === c ? ' picked' : '')} aria-pressed={pick === c} onClick={() => setPick(c)}>
                      <CardFace product={c.product} size="sm" subType={c.sub} />
                      <span className="top-name">{cardName(c.product)}</span>
                      <span className="mono small">{clp(c.value)}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            <div className="row gap wrap">
              <button className="btn" onClick={finish}>{pick ? 'Guardar mi Good Pull' : 'Terminar sin elegir'}</button>
              <button className="btn ghost" onClick={() => setParams({})}>Volver a la lista</button>
            </div>
          </>
        )}
      </main>
    );
  }

  // ----- Paso 1: lista rápida para registrar -----
  const setChoices = !product?.group_id ? sets.filter(s => s.card_count && (!setQuery || setTitle(s).toLowerCase().includes(setQuery.toLowerCase()))).slice(0, 30) : [];
  return (
    <main className="page open-page">
      <Link to="/mi?tab=sellados" className="back">← Mis sellados</Link>
      <header className="open-head">
        <CardFace product={product} size="xs" />
        <div>
          <p className="eyebrow">Abriendo</p>
          <h1 className="open-title">{product?.name}</h1>
          <p className="mono">{count} {count === 1 ? 'carta registrada' : 'cartas registradas'}</p>
        </div>
      </header>

      {!groupId ? (
        <section>
          <p className="muted">¿De qué colección son las cartas?</p>
          <input id="op-set" className="search" type="search" placeholder="Buscar colección" value={setQuery} onChange={e => setSetQuery(e.target.value)} />
          <ul className="result-list">
            {setChoices.map(s => <li key={s.group_id}><button className="result" onClick={() => setGroupId(s.group_id)}><span className="result-main"><span className="result-name">{setTitle(s)}</span><span className="muted small">{s.card_count} cartas</span></span></button></li>)}
          </ul>
        </section>
      ) : (
        <>
          <p className="muted small">Toca cada carta que te salió{set ? ` de ${setTitle(set)}` : ''}. Si te equivocas, usa Deshacer.</p>
          <input id="op-search" className="search" type="search" placeholder="Buscar por nombre o número" value={q} onChange={e => setQ(e.target.value)} />
          {!products ? <p className="muted">Cargando cartas…</p> : (
            <ul className="fast-list">
              {list.map(c => {
                const sub = mainPrice(c.base)?.sub_type || 'Normal';
                const n = added.filter(a => c.members.some(m => m.product_id === a.product.product_id)).length;
                return (
                  <li key={c.key}>
                    <button className="fast-row" onClick={() => add(c)} aria-label={`Agregar ${cardName(c.base)} ${cardNumber(c.base)}`}>
                      <span className="mono fast-num">{cardNumber(c.base)}</span>
                      <CardFace product={c.base} size="xs" subType={sub} />
                      <span className="fast-name"><RarityDot rarity={c.base.rarity} />{cardName(c.base)}</span>
                      <span className="mono small">{clp(priceOf(c.base, sub).clp)}</span>
                      <span className={'fast-plus' + (n ? ' on' : '')}>{n ? `+${n}` : '+'}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <div className="open-bar">
        <span className="small">{added[0] ? <>+1 <strong>{cardName(added[0].product)}</strong></> : 'Aún no agregas cartas'}</span>
        <button className="btn small ghost" disabled={!added.length} onClick={undo}>Deshacer</button>
        <button className="btn small" onClick={() => setParams({ paso: 'hit' })}>Terminé</button>
      </div>
    </main>
  );
}
