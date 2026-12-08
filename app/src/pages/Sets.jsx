import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { clp, fmtDate, mainPrice } from '../lib/format.js';
import { cardName, isSpecialSet, organizeSets, setCode, setTitle, subsetLabel } from '../lib/catalog.js';
import { CardFace } from '../components/CardFace.jsx';
import ProductSheet from '../components/ProductSheet.jsx';
import { Empty, Progress, ScanIcon, Segmented, SetSymbol } from '../components/ui.jsx';

export default function Sets() {
  const { sets, progressBySet, rate, priceOf, backend, loading, setScanner } = useStore();
  const [params, setParams] = useSearchParams();
  const [lang, setLang] = useState(params.get('lang') || 'EN');
  const mineOnly = params.get('mias') === '1';
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [open, setOpen] = useState(null);

  // Buscar cartas por nombre (con pausa para no consultar en cada tecla)
  useEffect(() => {
    if (q.trim().length < 3) { setFound([]); return; }
    const t = setTimeout(() => backend.searchProducts(q.trim()).then(setFound).catch(() => setFound([])), 300);
    return () => clearTimeout(t);
  }, [q, backend]);

  // Series → expansiones (más nuevas primero) → subcolecciones
  const groups = useMemo(() => {
    const n = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const s = n(q.trim());
    const list = sets.filter(x =>
      (lang === 'ALL' || x.language === lang) &&
      (!mineOnly || progressBySet.has(x.group_id)) &&
      (!s || n(x.name).includes(s) || n(x.name_es).includes(s) || n(x.abbreviation) === s));
    return organizeSets(list);
  }, [sets, lang, mineOnly, q, progressBySet]);
  const total = useMemo(() => groups.reduce((a, [, l]) => a + l.length + l.reduce((b, x) => b + x.subsets.length, 0), 0), [groups]);

  return (
    <main className="page">
      <header className="page-head">
        <div className="row gap title-row">
          <h1>Colecciones</h1>
          <button className="btn small" onClick={() => setScanner({})}><ScanIcon /> Escanear</button>
        </div>
        <input id="set-search" className="search" type="search" placeholder="Buscar colección o carta (ej: Charizard)" value={q} onChange={e => setQ(e.target.value)} />
        <div className="row gap wrap">
          <Segmented label="Idioma" value={lang} onChange={setLang} options={[['EN', 'Inglés y español'], ['JP', 'Japonés'], ['ALL', 'Todas']]} />
          <button className={'chip' + (mineOnly ? ' on' : '')} aria-pressed={mineOnly}
            onClick={() => setParams(mineOnly ? {} : { mias: '1' })}>Solo las mías</button>
        </div>
      </header>

      {found.length > 0 && (
        <section>
          <div className="sec-head"><h2>Cartas y productos</h2><span className="muted small">{found.length} resultados</span></div>
          <ul className="result-list">
            {found.map(p => (
              <li key={p.product_id}>
                <button className="result" onClick={() => setOpen(p)}>
                  <CardFace product={p} size="xs" />
                  <span className="result-main">
                    <span className="result-name">{cardName(p)}</span>
                    <span className="muted small">{setTitle(p.set)} · {p.kind === 'sealed' ? 'Sellado' : p.number}</span>
                  </span>
                  <span className="mono small">{clp(priceOf(p, mainPrice(p)?.sub_type).clp ?? 0)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!loading && groups.length === 0 && (
        <Empty title={mineOnly ? 'Todavía no tienes colecciones empezadas' : 'Sin resultados'}>
          {mineOnly ? 'Quita el filtro "Solo las mías" para ver el catálogo completo.' : lang === 'JP' && backend.demo ? 'El modo demo incluye solo colecciones en inglés. Con la base de datos conectada verás todas las japonesas.' : 'Prueba con otro nombre.'}
        </Empty>
      )}

      {groups.length > 0 && !q && <p className="muted small">{total} colecciones · ordenadas por serie, de la más nueva a la más antigua.</p>}

      {groups.map(([series, list]) => (
        <section key={series}>
          <div className="sec-head"><h2 className="era">{series}</h2><span className="muted small">{list.length}</span></div>
          <ul className="set-list">
            {list.flatMap(({ set: s, subsets }) => [s, ...subsets].map(x => {
              const e = progressBySet.get(x.group_id);
              const owned = e?.cards.size || 0;
              const sub = subsetLabel(x);
              const code = setCode(x);
              return (
                <li key={x.group_id} className={sub ? 'is-subset' : ''}>
                  <Link to={`/set/${x.group_id}`} className={'set-row' + (owned ? ' started' : '')}>
                    {!sub ? <SetSymbol set={x} size={38} /> : <span className="set-symbol-gap" aria-hidden="true" />}
                    <div className="set-row-main">
                      <span className="set-name">
                        {sub ? `↳ ${sub}` : setTitle(x)}
                        {!sub && (code ? <span className="set-code">{code}</span> : isSpecialSet(x) ? <span className="set-code special">Especial</span> : null)}
                      </span>
                      <span className="muted small">{x.card_count ? `${x.card_count} cartas` : `${x.sealed_count || 0} productos sellados`}{x.published_on ? ` · ${fmtDate(x.published_on)}` : ''}{x.language !== 'EN' ? ` · ${x.language}` : ''}</span>
                    </div>
                    <div className="set-row-side">
                      <span className="mono small">{x.card_count ? `${owned}/${x.card_count}` : ''}</span>
                      <span className="muted small">{x.set_value_usd ? clp(x.set_value_usd * rate) : ''}</span>
                    </div>
                    {x.card_count > 0 && <Progress value={owned} max={x.card_count} label={`Progreso ${x.name}`} />}
                  </Link>
                </li>
              );
            }))}
          </ul>
        </section>
      ))}
      {open && <ProductSheet key={open.product_id} product={open} onClose={() => setOpen(null)} />}
    </main>
  );
}
