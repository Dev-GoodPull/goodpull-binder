import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { clp, fmtDate, pct } from '../lib/format.js';
import { CardFace } from '../components/CardFace.jsx';
import ProductSheet from '../components/ProductSheet.jsx';
import { Bell, BrandLockup, Empty, Progress, ScanIcon, SetSymbol, Sparkline } from '../components/ui.jsx';
import { cardName, setTitle } from '../lib/catalog.js';

export default function Home() {
  const { backend, portfolio, fx, valueOf, priceSource, items, sets, progressBySet, reload, isPro, openPaywall, setScanner, unread, user, setGuest, notify } = useStore();
  const [sharing, setSharing] = useState(false);
  const [snaps, setSnaps] = useState([]);
  const [open, setOpen] = useState(null);
  const [examples, setExamples] = useState(backend.demo && backend.hasExamples?.());

  useEffect(() => { backend.snapshots().then(setSnaps).catch(() => {}); }, [backend]);

  const inProgress = useMemo(() => sets
    .filter(s => progressBySet.has(s.group_id))
    .map(s => { const e = progressBySet.get(s.group_id); return { ...s, owned: e.cards.size, valueClp: e.valueClp }; })
    .sort((a, b) => b.owned / (b.card_count || 1) - a.owned / (a.card_count || 1))
    .slice(0, 6), [sets, progressBySet]);

  // Productos abiertos con cartas por registrar y sellados por decidir (recordatorios)
  const toRegister = useMemo(() => items.filter(i => i.sealed_status === 'abierto' && i.cards_pending), [items]);
  const toDecide = useMemo(() => items.filter(i => i.sealed_status === 'pendiente' && i.quantity > 0), [items]);

  const top = useMemo(() => [...items]
    .filter(i => i.quantity > 0 && i.product && !i.product.custom && i.sealed_status !== 'abierto')
    .sort((a, b) => valueOf(b) - valueOf(a))
    .slice(0, 6), [items, valueOf]);

  const up = portfolio.gain >= 0;

  const shareCollection = async () => {
    setSharing(true);
    try {
      const [{ renderCollectionImage }, { shareFile }] = await Promise.all([import('../lib/shareImage.js'), import('../lib/share.js')]);
      const top = sets.filter(s => progressBySet.has(s.group_id))
        .map(s => ({ title: setTitle(s), owned: progressBySet.get(s.group_id).cards.size, total: s.card_count || 1 }))
        .sort((a, b) => b.owned / b.total - a.owned / a.total);
      const blob = await renderCollectionImage({ valueClp: portfolio.value, cards: portfolio.cards, sealed: portfolio.sealed, sets: top });
      await shareFile('goodpull-binder-mi-coleccion.png', blob, { title: 'Mi colección', text: 'Mi colección en GoodPull Binder' });
    } catch (er) { if (er?.name !== 'AbortError') notify('No se pudo crear la imagen'); }
    setSharing(false);
  };
  const first = snaps[0];

  return (
    <main className="page">
      <header className="app-top">
        <BrandLockup width={150} />
        <div className="row gap">
          {user && <Bell count={unread} />}
          <button className="btn small ghost" onClick={() => setScanner({})} aria-label="Escanear cartas"><ScanIcon /> Escanear{!isPro && <span className="pro-pill small-pill">PRO</span>}</button>
        </div>
      </header>
      {backend.demo && (
        <div className="banner">
          <p><strong>Modo demo.</strong> Catálogo real de todas las colecciones con precios de una fecha fija. Tus cambios se guardan solo en este dispositivo.</p>
          {examples && (
            <button className="btn small ghost" onClick={async () => { await backend.clearExamples(); setExamples(false); reload(); }}>
              Borrar colección de ejemplo
            </button>
          )}
        </div>
      )}

      <section className="hero">
        <p className="eyebrow">Valor de tu colección</p>
        <p className="hero-value">{clp(portfolio.value)}</p>
        <p className="muted">{priceSource === 'cl' ? 'Precio Chile (TCGMatch) cuando existe; si no, TCGplayer' : 'Precios TCGplayer'} · dólar {clp(fx.usd_clp)}</p>
        <div className="hero-stats">
          <div><span className="k">Invertido</span><span className="v">{clp(portfolio.invested)}</span></div>
          <div><span className="k">Vendido este mes</span><span className="v">{clp(portfolio.soldMonth)}</span>{portfolio.sold > portfolio.soldMonth && <span className="k-sub">Total {clp(portfolio.sold)}</span>}</div>
          <div><span className="k">Ganancia total</span><span className={'v ' + (up ? 'pos' : 'neg')}>{clp(portfolio.gain)} <small>{pct(portfolio.gainPct)}</small></span></div>
          <div><span className="k">Cartas · sellados</span><span className="v">{portfolio.cards.toLocaleString('es-CL')} · {portfolio.sealed}</span></div>
        </div>
        {!isPro ? (
          <button className="pro-teaser" onClick={() => openPaywall('history')}>
            <span>Gráfico de cómo cambia el valor de tu colección</span><span className="pro-pill">PRO</span>
          </button>
        ) : snaps.length > 1 ? (
          <div className="hero-chart">
            <Sparkline points={snaps.map(s => ({ y: s.value_clp }))} height={64} />
            <p className="muted small">Desde {fmtDate(first.day)}: {clp(first.value_clp)} → {clp(snaps.at(-1).value_clp)}</p>
          </div>
        ) : (
          <p className="muted small hero-note">El gráfico de evolución aparece desde el segundo día de precios.</p>
        )}
      </section>

      {toRegister.length > 0 && (
        <Link className="reminder" to={`/abrir/${toRegister[0].id}`}>
          <span className="reminder-ico" aria-hidden="true">!</span>
          <span><strong>{toRegister.length === 1 ? `Abriste ${toRegister[0].product?.name}` : `${toRegister.length} productos abiertos`}</strong>
            <span className="small">Tienes cartas por registrar. Toca para seguir.</span></span>
        </Link>
      )}
      {toDecide.length > 0 && (
        <Link className="reminder soft" to="/mi?tab=sellados">
          <span className="reminder-ico" aria-hidden="true">?</span>
          <span><strong>{toDecide.length === 1 ? '1 producto por decidir' : `${toDecide.length} productos por decidir`}</strong>
            <span className="small">¿Lo abres o lo guardas sellado?</span></span>
        </Link>
      )}

      {!user && (
        <div className="banner">
          <p><strong>Estás explorando sin cuenta.</strong> Crea tu cuenta gratis para guardar tu colección y ver cuánto vale.</p>
          <button className="btn small" onClick={() => setGuest(false)}>Crear cuenta</button>
        </div>
      )}
      {user && items.length > 0 && (
        <button className="btn ghost share-btn" disabled={sharing} onClick={shareCollection}>{sharing ? 'Creando imagen…' : 'Compartir mi colección'}</button>
      )}

      <div className="quick">
        <Link className="btn" to="/sets">Agregar cartas</Link>
        <Link className="btn ghost" to="/compras?nueva=1">Registrar compra</Link>
      </div>

      <section>
        <div className="sec-head"><h2>Colecciones en progreso</h2><Link to="/sets?mias=1" className="link small">Ver todas</Link></div>
        {inProgress.length === 0 ? (
          <Empty title="Aún no tienes cartas" action={<Link className="btn" to="/sets">Elegir una colección</Link>}>
            Entra a una colección y toca cada carta que te salga.
          </Empty>
        ) : (
          <ul className="set-list">
            {inProgress.map(s => (
              <li key={s.group_id}>
                <Link to={`/set/${s.group_id}`} className="set-row started">
                  <SetSymbol set={s} size={38} />
                  <div className="set-row-main">
                    <span className="set-name">{setTitle(s)}</span>
                    <span className="mono small muted">{s.owned}/{s.card_count} · {clp(s.valueClp)}</span>
                  </div>
                  <Progress value={s.owned} max={s.card_count} label={`Progreso ${s.name}`} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {top.length > 0 && (
        <section>
          <div className="sec-head"><h2>Tus cartas más valiosas</h2></div>
          <div className="top-strip">
            {top.map(it => (
              <button key={it.id} className="top-card" onClick={() => setOpen(it.product)}>
                <CardFace product={it.product} size="sm" subType={it.sub_type} />
                <span className="top-name">{cardName(it.product)}</span>
                {it.product.number && <span className="mono small muted">{it.product.number}</span>}
                <span className="mono small">{clp(valueOf(it))}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {open && <ProductSheet key={open.product_id} product={open} onClose={() => setOpen(null)} />}
    </main>
  );
}
