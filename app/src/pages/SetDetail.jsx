import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { cardNumber, clp, fmtDate, loadPref, mainPrice, savePref } from '../lib/format.js';
import { cardName, cardVariants, groupCards, parentNameOf, setCode, setTitle, setTitleEn, showsSpanish, subsetLabel, MASTER_EXTRAS } from '../lib/catalog.js';
import { CardFace } from '../components/CardFace.jsx';
import ProductSheet from '../components/ProductSheet.jsx';
import { Chip, ChipRow, Empty, RarityDot, Ring, ScanIcon, Segmented, SetSymbol, ShareIcon } from '../components/ui.jsx';
import { friendlyError } from '../lib/legal.js';
import { tap } from '../lib/haptics.js';
import { maybeAskReview } from '../lib/review.js';

const VIEWS = [['all', 'Todas'], ['have', 'Tengo'], ['miss', 'Me faltan']];

export default function SetDetail() {
  const { gid } = useParams();
  const groupId = Number(gid);
  const { sets, items, priceOf, backend, adjust, activePurchase, setActivePurchase, notify, allow, isPro, setScanner, opening } = useStore();
  const nav = useNavigate();
  const [sharing, setSharing] = useState(false);
  const set = sets.find(s => s.group_id === groupId);
  const [products, setProducts] = useState(null);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState('cards');
  // "Ver: Todas · Tengo · Me faltan" se recuerda para la próxima vez
  const [show, setShowState] = useState(() => loadPref('gp-set-view', 'all'));
  const setShow = v => { setShowState(v); savePref('gp-set-view', v); };
  const [hint, setHint] = useState(() => loadPref('gp-hint-set', '') !== '1');
  const hideHint = () => { setHint(false); savePref('gp-hint-set', '1'); };
  const [pop, setPop] = useState(null); // bolsillo recién agregado (animación)
  const [sort, setSort] = useState('num');
  const [modePref, setModePref] = useState(() => loadPref('binder-mode', 'basic'));
  const mode = modePref === 'master' && isPro ? 'master' : 'basic';
  const setMode = m => {
    if (m === 'master' && !allow('master')) return;
    setModePref(m); savePref('binder-mode', m);
  };
  const [open, setOpen] = useState(null);

  useEffect(() => {
    setProducts(null); setErr(null);
    backend.getSetProducts(groupId).then(setProducts).catch(e => setErr(friendlyError(e.message)));
  }, [groupId, backend]);

  const setInfo = set && { name: set.name, name_es: set.name_es, language: set.language, abbreviation: set.abbreviation, dex: set.dex };
  const withSet = p => ({ ...p, set: setInfo });

  // Cantidades que tienes por producto y por variante
  const counts = useMemo(() => {
    const byProduct = new Map(), byVariant = new Map(), bestSub = new Map();
    for (const it of items) {
      if (!(it.quantity > 0)) continue;
      byProduct.set(it.product_id, (byProduct.get(it.product_id) || 0) + it.quantity);
      // Para el brillo en modo básico: si tienes alguna versión holo/reverse, se muestra esa
      const prev = bestSub.get(it.product_id);
      if (!prev || /holo/i.test(it.sub_type)) bestSub.set(it.product_id, it.sub_type);
      const k = it.product_id + '|' + it.sub_type;
      byVariant.set(k, (byVariant.get(k) || 0) + it.quantity);
    }
    return { byProduct, byVariant, bestSub };
  }, [items]);

  const withSetAll = useMemo(() => (products || []).map(p => ({ ...p, set: set && { name: set.name, name_es: set.name_es, language: set.language, abbreviation: set.abbreviation, dex: set.dex } })), [products, set]);
  const cards = useMemo(() => groupCards(withSetAll), [withSetAll]);
  const subsets = useMemo(() => sets.filter(s => parentNameOf(s) === set?.name), [sets, set]);
  const parent = useMemo(() => { const n = parentNameOf(set); return n ? sets.find(s => s.name === n) : null; }, [sets, set]);
  const sealed = useMemo(() => (products || []).filter(p => p.kind === 'sealed'), [products]);

  // Master Set completo: subcolecciones + promos del set (se cargan solo en modo Master)
  const extraDefs = useMemo(() => {
    if (!set) return [];
    const defs = subsets.map(s => ({ id: 's' + s.group_id, label: subsetLabel(s) || setTitle(s), groupId: s.group_id, set: s }));
    for (const x of MASTER_EXTRAS[set.name] || []) {
      const g = sets.find(s => s.name === x.group);
      if (g) defs.push({ id: 'p' + g.group_id, label: x.label, groupId: g.group_id, set: g, match: x.match });
    }
    return defs;
  }, [set, sets, subsets]);
  const [extras, setExtras] = useState([]);
  useEffect(() => {
    if (mode !== 'master' || !extraDefs.length) { setExtras([]); return; }
    let alive = true;
    Promise.all(extraDefs.map(d => backend.getSetProducts(d.groupId).then(ps => {
      const info = { name: d.set.name, name_es: d.set.name_es, language: d.set.language, abbreviation: d.set.abbreviation, dex: d.set.dex };
      const list = ps.filter(p => p.kind === 'card' && (!d.match || d.match.test(p.name || ''))).map(p => ({ ...p, set: info }));
      return { id: d.id, label: d.label, cards: groupCards(list) };
    }).catch(() => null))).then(r => { if (alive) setExtras(r.filter(x => x && x.cards.length)); });
    return () => { alive = false; };
  }, [mode, extraDefs, backend]);

  // Cada "bolsillo" del binder: una carta (básico) o una carta+variante (master)
  const pockets = useMemo(() => {
    // Básico: una carta por número (cualquier versión cuenta). Master: cada versión es una carta aparte.
    const list = mode === 'basic'
      ? cards.map(c => {
          const p = c.base, sub = mainPrice(p)?.sub_type || 'Normal';
          const ownedMember = c.members.find(m => counts.byProduct.get(m.product_id));
          return {
            key: c.key, p, members: c.members, sub, clp: priceOf(p, sub).clp, usd: mainPrice(p)?.market_usd,
            versions: cardVariants(c.members).length,
            have: c.members.reduce((a, m) => a + (counts.byProduct.get(m.product_id) || 0), 0),
            shownProduct: ownedMember || p,
            shownSub: ownedMember ? (counts.bestSub.get(ownedMember.product_id) || sub) : sub,
          };
        })
      : [{ id: 'main', label: null, cards }, ...extras].flatMap(sec => sec.cards.flatMap(c => cardVariants(c.members).map(v => ({
          key: v.product.product_id + '|' + v.sub, p: v.product, members: c.members, sub: v.sub, label: v.short,
          clp: priceOf(v.product, v.sub).clp, usd: v.usd, shownProduct: v.product, shownSub: v.sub,
          have: counts.byVariant.get(v.product.product_id + '|' + v.sub) || 0, section: sec.label,
        }))));
    return list;
  }, [cards, mode, counts, priceOf, extras]);

  const stats = useMemo(() => {
    const total = pockets.length, owned = pockets.filter(x => x.have > 0).length;
    const setValue = pockets.reduce((a, x) => a + (Number(x.clp) || 0), 0);
    const missing = pockets.filter(x => !x.have).reduce((a, x) => a + (Number(x.clp) || 0), 0);
    const chile = pockets.filter(x => x.p.prices_cl?.length).length;
    return { total, owned, setValue, missing, ownedValue: setValue - missing, chile };
  }, [pockets]);

  const visible = useMemo(() => {
    let l = pockets;
    if (show === 'have') l = l.filter(x => x.have > 0);
    if (show === 'miss') l = l.filter(x => !x.have);
    if (sort === 'price') l = [...l].sort((a, b) => (Number(b.usd) || 0) - (Number(a.usd) || 0));
    return l;
  }, [pockets, show, sort]);

  const quickAdd = async (pk, e) => {
    e.stopPropagation();
    try {
      const r = await adjust(pk.p, pk.sub, 1, activePurchase ? { purchase_id: activePurchase.id } : {});
      if (!r) return; // pidió crear cuenta
      tap();
      setPop(pk.key); setTimeout(() => setPop(k => (k === pk.key ? null : k)), 1100);
      if (hint) hideHint();
      notify(`+1 ${cardName(pk.p)} ${cardNumber(pk.p)}${mode === 'master' ? ` · ${pk.label}` : ''}`);
    } catch (er) { notify(friendlyError(er.message)); }
  };

  // ¡Set completo! (se celebra cuando pasa de incompleto a completo mientras miras el set)
  const complete = stats.total > 0 && stats.owned === stats.total;
  const wasComplete = useRef(null);
  const [justDone, setJustDone] = useState(false);
  useEffect(() => {
    if (!products) return;
    if (wasComplete.current === false && complete) { setJustDone(true); tap('heavy'); setTimeout(() => maybeAskReview(), 2500); }
    wasComplete.current = complete;
  }, [complete, products]);
  const openingHere = opening && (opening.groupId === groupId || !opening.groupId) ? opening : null;

  // Imagen para compartir en Instagram / TikTok con el progreso de la colección
  const shareProgress = async () => {
    setSharing(true);
    try {
      const [{ renderSetImage }, { shareFile }] = await Promise.all([import('../lib/shareImage.js'), import('../lib/share.js')]);
      const blob = await renderSetImage({ title: setTitle(set), owned: stats.owned, total: stats.total, valueClp: stats.ownedValue, cells: pockets.map(x => x.have > 0), complete });
      await shareFile(`goodpull-binder-${setCode(set) || set.group_id}.png`, blob, { title: setTitle(set), text: complete ? `¡Completé ${setTitle(set)}! · GoodPull Binder @goodpull.cl` : `Mi progreso en ${setTitle(set)} · GoodPull Binder` });
      if (complete) setTimeout(() => maybeAskReview(), 1500);
    } catch (er) { if (er?.name !== 'AbortError') notify('No se pudo crear la imagen'); }
    setSharing(false);
  };

  if (!set) return <main className="page"><Empty title="Colección no encontrada" action={<Link className="btn" to="/sets">Volver</Link>} /></main>;

  return (
    <main className="page">
      <Link to="/sets" className="back">← Colecciones</Link>
      <header className="set-head">
        <div className="set-head-text">
          <p className="eyebrow">{setCode(set) || (subsetLabel(set) ? 'Subcolección' : 'Expansión')} · {set.language === 'JP' ? 'Japonés' : 'Inglés y español'}{set.published_on ? ` · ${fmtDate(set.published_on)}` : ''}</p>
          {parent && <Link className="link small" to={`/set/${parent.group_id}`}>← {setTitle(parent)}</Link>}
          <div className="title-share">
            <SetSymbol set={set} size={36} />
            <h1>{setTitle(set)}</h1>
            <button className="icon-btn share-btn-ico" disabled={!products || sharing} onClick={shareProgress} aria-label="Compartir mi progreso" title="Compartir mi progreso"><ShareIcon /></button>
          </div>
          {showsSpanish() && set.name_es && <p className="muted small alt-name">{setTitleEn(set)}</p>}
          <p className="mono">{stats.owned} de {stats.total} {mode === 'master' ? 'variantes' : 'cartas'}</p>
        </div>
        <Ring value={stats.owned} max={stats.total} />
      </header>

      <div className="value-strip" role="group" aria-label="Valores del set">
        <div><span className="k">Set</span><span className="v">{clp(stats.setValue)}</span></div>
        <div><span className="k">Tienes</span><span className="v pos">{clp(stats.ownedValue)}</span></div>
        <div><span className="k">Falta</span><span className="v">{clp(stats.missing)}</span></div>
      </div>
      <p className="muted small strip-note">{stats.chile ? `${stats.chile} cartas con precio Chile; el resto, TCGplayer convertido a pesos.` : 'Precios de TCGplayer convertidos a pesos con el dólar del día.'}</p>

      {complete && products && (
        <div className={'complete-sticker' + (justDone ? ' fresh' : '')} role="status">
          <span className="complete-burst" aria-hidden="true" />
          <strong>¡SET COMPLETO!</strong>
          <span className="small">{stats.total} de {stats.total} {mode === 'master' ? 'variantes' : 'cartas'}</span>
          <button className="btn small" disabled={sharing} onClick={shareProgress}><ShareIcon /> {sharing ? 'Creando…' : 'Compartir'}</button>
        </div>
      )}

      {subsets.length > 0 && (
        <div className="subset-links">
          <span className="sec-label">Incluye</span>
          {subsets.map(s => <Link key={s.group_id} className="chip" to={`/set/${s.group_id}`}>{subsetLabel(s)} · {s.card_count}</Link>)}
        </div>
      )}

      {openingHere ? (
        <div className="banner active-p opening-banner">
          <p>Abriendo <strong>{openingHere.item.product?.name}</strong>: lo que agregues queda en esa compra.</p>
          <div className="row gap">
            <button className="btn small ghost" onClick={() => nav(`/abrir/${openingHere.item.id}`)}>Lista rápida</button>
            <button className="btn small" onClick={() => nav(`/abrir/${openingHere.item.id}?paso=hit`)}>Terminé</button>
          </div>
        </div>
      ) : activePurchase && (
        <div className="banner active-p">
          <p>Agregando cartas a la compra <strong>{activePurchase.description || activePurchase.store}</strong></p>
          <button className="btn small ghost" onClick={() => setActivePurchase(null)}>Terminar</button>
        </div>
      )}

      <button className="btn ghost scan-inline" onClick={() => setScanner({ groupId, setName: setTitle(set) })}>
        <ScanIcon /> Escanear cartas de este set {!isPro && <span className="pro-pill small-pill">PRO</span>}
      </button>

      <Segmented label="Tipo" value={tab} onChange={setTab} options={[['cards', `Cartas (${cards.length})`], ['sealed', `Sellados (${sealed.length})`]]} />

      {err && <p className="error">No se pudo cargar: {err}</p>}
      {!products && !err && <div className="binder skeleton" aria-busy="true">{Array.from({ length: 9 }).map((_, i) => <div key={i} className="pocket" />)}</div>}

      {products && tab === 'cards' && (
        <>
          <ChipRow label="Filtros">
            <span className="chip-label">Ver</span>
            {VIEWS.map(([v, l]) => <Chip key={v} on={show === v} onClick={() => setShow(v)}>{l}</Chip>)}
            <span className="chip-sep" aria-hidden="true" />
            <Chip on={sort === 'num'} onClick={() => setSort('num')} aria-label="Ordenar por número">N°</Chip>
            <Chip on={sort === 'price'} onClick={() => setSort('price')} aria-label="Ordenar por precio">$</Chip>
            <span className="chip-sep" aria-hidden="true" />
            <Chip on={mode === 'basic'} onClick={() => setMode('basic')}>Básico</Chip>
            <Chip on={mode === 'master'} onClick={() => setMode('master')}>{isPro ? 'Master' : 'Master · Pro'}</Chip>
          </ChipRow>
          {hint && (
            <div className="hint-card">
              <p className="small">
                {mode === 'basic'
                  ? 'Toca el + para sumar una carta, o tócala para ver todas sus versiones. En Básico cuenta una copia de cada carta.'
                  : `En Master cada versión es una carta aparte (${pockets.length} en total: normal, reverse, holo y patrones como Poké Ball${extras.length ? `, más ${extras.map(e => e.label).join(' y ')}` : ''}).`}
              </p>
              <button className="link small" onClick={hideHint}>Entendido</button>
            </div>
          )}
          {visible.length === 0 ? (
            <Empty title={show === 'miss' ? '¡Set completo!' : 'Nada por aquí'}>{show === 'have' ? 'Aún no tienes cartas de esta colección.' : ''}</Empty>
          ) : (
            <BinderSections pockets={visible} grouped={mode === 'master' && sort === 'num' && extras.length > 0} render={pk => (
                <div key={pk.key} className={'pocket' + (pk.have ? ' have' : '') + (pop === pk.key ? ' popped' : '')} onClick={() => setOpen({ product: pk.members[0], members: pk.members })}
                  role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setOpen({ product: pk.members[0], members: pk.members })}
                  aria-label={`${cardName(pk.p)} ${pk.p.number || ''}${pk.label ? ' ' + pk.label : ''}${pk.have ? `, tienes ${pk.have}` : ', te falta'}`}>
                  <CardFace product={pk.shownProduct} owned={pk.have > 0} size="sm" subType={pk.shownSub}
                    tag={mode === 'master' ? pk.label : null} pop={pop === pk.key} />
                  <div className="pocket-info">
                    <span className="pocket-name"><RarityDot rarity={pk.p.rarity} />{cardName(pk.p)}</span>
                    <span className="pocket-sub">
                      <span className="mono num">{cardNumber(pk.p)}</span>
                      <span className={'mono' + (pk.p.prices_cl?.length ? ' cl-price' : '')}>{pk.clp != null ? clp(pk.clp) : '—'}</span>
                    </span>
                  </div>
                  {pk.have > 1 && <span className="qty">×{pk.have}</span>}
                  {mode === 'basic' && pk.versions > 1 && <span className="vcount" title="Versiones de esta carta">{pk.versions} versiones</span>}
                  <button className="plus" onClick={e => quickAdd(pk, e)} aria-label={`Agregar ${pk.p.name}`}>+</button>
                </div>
              )} />
          )}
        </>
      )}

      {products && tab === 'sealed' && (
        sealed.length === 0 ? <Empty title="Sin productos sellados registrados" /> : (
          <ul className="result-list">
            {sealed.map(p => {
              const have = counts.byProduct.get(p.product_id) || 0;
              return (
                <li key={p.product_id}>
                  <button className="result" onClick={() => setOpen({ product: withSet(p), members: [withSet(p)] })}>
                    <CardFace product={p} size="xs" owned={have > 0} />
                    <span className="result-main">
                      <span className="result-name">{p.name}</span>
                      <span className="muted small">{have ? `Tienes ${have}` : 'No lo tienes'}</span>
                    </span>
                    <span className="mono small">{clp(priceOf(p, mainPrice(p)?.sub_type).clp ?? 0)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )
      )}
      {open && <ProductSheet key={open.product.product_id} product={open.product} members={open.members} onClose={() => setOpen(null)} />}
    </main>
  );
}

// En Master, el binder se separa por secciones (set principal, subcolecciones y promos)
function BinderSections({ pockets, grouped, render }) {
  if (!grouped) return <div className="binder">{pockets.map(render)}</div>;
  const secs = [];
  for (const pk of pockets) {
    const last = secs[secs.length - 1];
    if (last && last.label === (pk.section || null)) last.list.push(pk); else secs.push({ label: pk.section || null, list: [pk] });
  }
  return secs.map(sec => (
    <section key={sec.label || 'main'} className="binder-section">
      {sec.label && <h3 className="binder-sec-head">{sec.label} <span className="muted small">{sec.list.filter(x => x.have).length} de {sec.list.length}</span></h3>}
      <div className="binder">{sec.list.map(render)}</div>
    </section>
  ));
}
