import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { clp, subLabel, clPrice, tcgmatchUrl, tcgplayerUrl, usd, mainPrice } from '../lib/format.js';
import { cardName, setTitle, variantLabel } from '../lib/catalog.js';
import { CONFIG } from '../lib/config.js';
import { CardFace } from '../components/CardFace.jsx';
import SellSheet from '../components/SellSheet.jsx';
import TradeCalc from '../components/TradeCalc.jsx';
import { proxiedPhoto, publicBase, publicUrl, slugify } from '../lib/publicLink.js';
import { Block, Chip, ChipRow, Empty, Segmented, Sheet } from '../components/ui.jsx';
import { friendlyError } from '../lib/legal.js';

const PCTS = [100, 95, 90, 85, 80];
const WANT_PCTS = [100, 90, 80, 70, 60, 50]; // cuánto pagas por lo que buscas
const ROUNDS = [[0, 'Sin redondeo'], [100, '$100'], [500, '$500'], [1000, '$1.000']];
const label = it => {
  if (it.product.kind === 'sealed') return it.product.name;
  const cn = cardName(it.product), vl = variantLabel(it.product);
  return `${cn}${vl && !cn.toLowerCase().includes(vl.toLowerCase()) ? ` · ${vl}` : ''}`;
};
const meta = it => [it.product.custom ? 'Producto propio' : setTitle(it.product.set), it.product.number, ...(it.product.kind === 'card' ? [subLabel(it.sub_type), it.condition] : []), it.language].filter(Boolean).join(' · ');

// Vitrina: las cartas que vendes o cambias (con tu precio) y las que buscas, para compartir en PDF
export default function Showcase() {
  const { items, showcase, showcasePrice, setShowcase, addToShowcase, seller, saveSeller, wishlist, priceOf, valueOf, isPro, limits, openPaywall, notify, requireAccount, pdfStatus, pdfQuota, wantPrice, setWantPrice, showcaseSnapshot, publishShowcase, rate } = useStore();
  const [picking, setPicking] = useState(false);
  const [selling, setSelling] = useState(null);
  const [include, setInclude] = useState('both'); // qué va en el PDF: both · offer · wants
  const [trading, setTrading] = useState(false);
  const [slug, setSlug] = useState('');
  const [busy, setBusy] = useState(false);
  const [contact, setContact] = useState(null); // edición del contacto

  const offer = useMemo(() => showcase.map(it => ({ it, qty: Math.min(it.showcase_qty, it.quantity), price: showcasePrice(it) })), [showcase, showcasePrice]);
  const wants = useMemo(() => wishlist.filter(w => w.product).map(w => ({ w, product: w.product, sub: w.sub_type, price: wantPrice(w), ref: priceOf(w.product, w.sub_type).clp || 0 })), [wishlist, priceOf, wantPrice]);
  const total = offer.reduce((a, o) => a + o.price * o.qty, 0);
  const units = offer.reduce((a, o) => a + o.qty, 0);
  const proOnly = fn => (...a) => (isPro ? fn(...a) : openPaywall('showcaseEdit'));
  // Atajos: agregar de una vez todas tus cartas, o solo las copias que te sobran
  const free = useMemo(() => items.filter(it => it.quantity > 0 && it.product && !(it.showcase_qty > 0) && it.sealed_status !== 'abierto' && it.product.kind === 'card'), [items]);
  const dupesLeft = useMemo(() => free.filter(it => it.quantity > 1), [free]);
  const allLeft = free;
  const quickAdd = async (list, qtyOf, what) => {
    if (!requireAccount()) return;
    setBusy(true);
    try { const n = await addToShowcase(list, qtyOf); if (n) notify(`${n} ${n === 1 ? 'carta agregada' : 'cartas agregadas'} a tu vitrina (${what})`); }
    catch (e) { notify(friendlyError(e.message)); }
    finally { setBusy(false); }
  };
  const saveWant = (x, raw) => {
    const v = raw === '' ? null : Math.min(1e9, Number(raw));
    if ((x.w.offer_price_clp ?? null) === v) return;
    setWantPrice(x.w, v);
  };

  const exportPdf = async () => {
    const pdfOffer = include === 'wants' ? [] : offer, pdfWants = include === 'offer' ? [] : wants;
    if (!pdfOffer.length && !pdfWants.length) return notify(include === 'wants' ? 'Agrega cartas a tus deseos primero (♥ en la ficha de cada carta)' : 'Agrega cartas a tu vitrina primero');
    setBusy(true);
    try {
      if (!(await pdfQuota.check())) return; // plan gratis: ya creó los PDF del mes (abre la pantalla Pro)
      const [{ renderShowcasePdf }, { shareFile }] = await Promise.all([import('../lib/showcasePdf.js'), import('../lib/share.js')]);
      const blob = await renderShowcasePdf({
        offer: pdfOffer.map(o => ({ product: o.it.product, sub: o.it.sub_type, qty: o.qty, price: o.price, condition: o.it.condition, language: o.it.language })),
        wants: pdfWants.map(x => ({ product: x.product, sub: x.sub, price: x.price, own: isPro && (x.w.offer_price_clp != null || Number(seller.want_pct) !== 100) })),
        seller: isPro ? { alias: seller.seller_alias, instagram: seller.seller_instagram, whatsapp: seller.seller_whatsapp } : null,
        pro: isPro, url: seller.showcase_public && seller.showcase_slug ? publicUrl(seller.showcase_slug) : (CONFIG.social?.downloadUrl || 'https://binder.goodpull.cl'),
      });
      if (!(await pdfQuota.consume())) return; // se cuenta recién cuando el PDF está listo
      const day = new Date().toISOString().slice(0, 10);
      await shareFile(`vitrina-goodpull-${day}.pdf`, blob, { title: 'Mi vitrina', text: 'Mis cartas en venta y cambio · GoodPull Binder @goodpull.cl' });
    } catch (e) { if (e?.name !== 'AbortError') notify('No se pudo crear el PDF'); }
    finally { setBusy(false); }
  };

  // Imagen para historia de Instagram con las cartas de la vitrina (o lo que buscas)
  const exportStory = async () => {
    const mode = include === 'wants' ? 'wants' : 'offer';
    const cards = mode === 'wants' ? showcaseSnapshot.wants : showcaseSnapshot.offer;
    if (!cards.length) return notify(mode === 'wants' ? 'Agrega cartas a tus deseos primero' : 'Agrega cartas a tu vitrina primero');
    setBusy(true);
    try {
      const [{ showcaseStory }, { shareFile }] = await Promise.all([import('../lib/shareImage.js'), import('../lib/share.js')]);
      const blob = await showcaseStory({
        cards, mode, alias: seller.seller_alias || '', ownWants: showcaseSnapshot.ownWants, photoUrl: id => proxiedPhoto(id),
        link: seller.showcase_public && seller.showcase_slug ? publicUrl(seller.showcase_slug) : '',
      });
      await shareFile(`vitrina-goodpull-${mode === 'wants' ? 'busco' : 'vendo'}.png`, blob, { title: 'Mi vitrina', text: 'GoodPull Binder · @goodpull.cl' });
    } catch (e) { if (e?.name !== 'AbortError') notify('No se pudo crear la imagen'); }
    finally { setBusy(false); }
  };
  // Link para compartir
  const link = seller.showcase_slug ? publicUrl(seller.showcase_slug) : '';
  const shareLink = async () => {
    const text = `Mi vitrina de cartas Pokémon: ${link}`;
    try {
      if (navigator.share) { await navigator.share({ title: 'Mi vitrina · GoodPull Binder', text, url: link }); return; }
      await navigator.clipboard.writeText(link); notify('Link copiado');
    } catch (e) { if (e?.name !== 'AbortError') notify('Copia el link: ' + link); }
  };
  const copyLink = async () => { try { await navigator.clipboard.writeText(link); notify('Link copiado'); } catch { notify(link); } };
  const activate = async () => {
    const name = slug || seller.showcase_slug || slugify(seller.seller_alias);
    if (await publishShowcase(true, name)) notify('Tu vitrina ya tiene link');
  };

  const savePrice = async (it, raw) => {
    const v = raw === '' ? null : Math.min(1e9, Number(raw));
    if ((it.showcase_price_clp ?? null) === v) return;
    try { await setShowcase(it, it.showcase_qty, v); notify(v == null ? 'Vuelve al precio de referencia' : `Precio: ${clp(v)}`); }
    catch (e) { notify(friendlyError(e.message)); }
  };

  return (
    <>
      <div className="value-strip">
        <div><span className="k">Cartas</span><span className="v">{offer.length}</span></div>
        <div><span className="k">Copias</span><span className="v">{units}</span></div>
        <div><span className="k">Total</span><span className="v">{clp(total)}</span></div>
        <div><span className="k">Busco</span><span className="v">{wants.length}</span></div>
      </div>
      <div className="row gap wrap">
        <button className="btn" onClick={() => requireAccount() && setPicking(true)}>+ Agregar cartas</button>
        {dupesLeft.length > 0 && <button className="btn ghost" disabled={busy} onClick={() => quickAdd(dupesLeft, it => it.quantity - 1, 'repetidas')}>+ Mis repetidas ({dupesLeft.length})</button>}
        {allLeft.length > 0 && <button className="btn ghost" disabled={busy} onClick={() => quickAdd(allLeft, it => it.quantity, 'todas')}>+ Todas mis cartas ({allLeft.length})</button>}
      </div>
      <div className="pdf-box">
        <Segmented label="Qué va en el PDF" value={include} onChange={setInclude}
          options={[['both', 'Vendo y busco'], ['offer', 'Solo vendo'], ['wants', 'Solo busco']]} />
        <button className="btn pw-cta" disabled={busy} onClick={exportPdf}>{busy ? 'Creando PDF…' : 'Exportar PDF'}</button>
        <button className="btn ghost" disabled={busy} onClick={exportStory}>Imagen para Instagram</button>
        <p className="muted small">{include === 'both' ? 'Ideal para cambiar: muestra lo que ofreces y lo que buscas, cada una con su precio.' : include === 'offer' ? 'Solo las cartas que vendes o cambias.' : 'Solo las cartas que buscas, con lo que pagas por cada una.'} La imagen para Instagram es una historia con hasta 12 cartas{include === 'both' ? ' (las que vendes)' : ''}.</p>
      </div>

      <div className="pdf-box">
        <strong>Link de tu vitrina</strong>
        {seller.showcase_public && link ? (
          <>
            <p className="mono small share-link">{link}</p>
            <div className="row gap wrap">
              <button className="btn pw-cta" onClick={shareLink}>Compartir link</button>
              <button className="btn ghost" onClick={copyLink}>Copiar</button>
              <a className="btn ghost" href={link} target="_blank" rel="noopener noreferrer">Ver página</a>
              <button className="btn ghost" onClick={() => publishShowcase(false, seller.showcase_slug)}>Desactivar</button>
            </div>
            <p className="muted small">Se actualiza solo cuando cambias tu vitrina o tus precios. Muestra tus cartas, precios y el contacto que elegiste; nunca tu correo ni el resto de tu colección.</p>
          </>
        ) : (
          <>
            <p className="muted small">Una página con tus cartas y precios para pegar en tu bio de Instagram o en grupos de venta. Siempre al día, sin mandar un PDF nuevo.</p>
            <label>Nombre del link
              <input id="sc-slug" placeholder={slugify(seller.seller_alias) || 'ej. edutcg'} value={slug || seller.showcase_slug || ''}
                onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30))} />
            </label>
            <p className="mono small share-link">{publicBase().replace(/^https?:\/\//, '')}/v/{slug || seller.showcase_slug || slugify(seller.seller_alias) || 'tu-nombre'}</p>
            <button className="btn" onClick={activate}>Activar link</button>
          </>
        )}
      </div>

      <button className="btn ghost" onClick={() => setTrading(true)}>⇄ Calculadora de cambio</button>
      {!isPro && (
        <p className="muted small">Plan gratis: {showcase.length} de {limits.showcase} cartas, con precio de referencia · PDF este mes: {Math.min(pdfStatus.used, pdfStatus.limit ?? limits.pdfsMonth)} de {pdfStatus.limit ?? limits.pdfsMonth}. <button className="link" onClick={() => openPaywall('showcaseEdit')}>Con Pro: ilimitada, PDF sin límite, tus precios y tu contacto</button></p>
      )}

      <div className="blocks">
        <Block title="Precios" summary={isPro ? `${seller.showcase_pct}%${seller.showcase_round ? ` · redondeo ${clp(seller.showcase_round)}` : ''}` : <span className="pro-pill small-pill">PRO</span>}>
          <p className="muted small">Cada carta parte con el precio de referencia. Ajústalo para todas de una vez; las que edites a mano mantienen tu precio.</p>
          <ChipRow label="Porcentaje de la referencia">
            {PCTS.map(p => <Chip key={p} on={isPro && Number(seller.showcase_pct) === p} onClick={proOnly(() => saveSeller({ showcase_pct: p }))}>{p}%</Chip>)}
          </ChipRow>
          <ChipRow label="Busco: pago este % de la referencia">
            {WANT_PCTS.map(p => <Chip key={p} on={isPro && Number(seller.want_pct || 100) === p} onClick={proOnly(() => saveSeller({ want_pct: p }))}>{p}%</Chip>)}
          </ChipRow>
          <ChipRow label="Redondeo">
            {ROUNDS.map(([v, l]) => <Chip key={v} on={isPro && Number(seller.showcase_round) === v} onClick={proOnly(() => saveSeller({ showcase_round: v }))}>{l}</Chip>)}
          </ChipRow>
        </Block>
        <Block title="Tu contacto en el PDF" summary={isPro ? (seller.seller_alias || 'Opcional') : <span className="pro-pill small-pill">PRO</span>}>
          <p className="muted small">Opcional. Sale arriba del PDF para que te escriban. Nunca se muestra el correo de tu cuenta.</p>
          {contact ? (
            <form className="form-grid" onSubmit={async e => {
              e.preventDefault();
              const ig = contact.seller_instagram.replace(/^@/, '').trim(), wa = contact.seller_whatsapp.trim();
              if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) return notify('Revisa tu usuario de Instagram');
              if (wa && !/^\+?[0-9 ]{6,20}$/.test(wa)) return notify('Revisa tu WhatsApp (solo números, ej: +56 9 1234 5678)');
              try { await saveSeller({ seller_alias: contact.seller_alias.trim().slice(0, 40) || null, seller_instagram: ig || null, seller_whatsapp: wa || null }); setContact(null); notify('Contacto guardado'); }
              catch (er) { notify(friendlyError(er.message)); }
            }}>
              <label className="span2">Nombre o alias
                <input id="sc-alias" maxLength={40} placeholder="Ej: Edu TCG" value={contact.seller_alias} onChange={e => setContact({ ...contact, seller_alias: e.target.value })} />
              </label>
              <label>Instagram
                <input id="sc-ig" maxLength={31} placeholder="@usuario" value={contact.seller_instagram} onChange={e => setContact({ ...contact, seller_instagram: e.target.value })} />
              </label>
              <label>WhatsApp
                <input id="sc-wa" inputMode="tel" maxLength={20} placeholder="+56 9 1234 5678" value={contact.seller_whatsapp} onChange={e => setContact({ ...contact, seller_whatsapp: e.target.value })} />
              </label>
              <button className="btn span2" type="submit">Guardar contacto</button>
            </form>
          ) : (
            <>
              {isPro && (seller.seller_alias || seller.seller_instagram || seller.seller_whatsapp) && (
                <p className="small">{[seller.seller_alias, seller.seller_instagram && '@' + seller.seller_instagram, seller.seller_whatsapp].filter(Boolean).join(' · ')}</p>
              )}
              <button className="btn small ghost" onClick={proOnly(() => setContact({ seller_alias: seller.seller_alias || '', seller_instagram: seller.seller_instagram || '', seller_whatsapp: seller.seller_whatsapp || '' }))}>Editar contacto</button>
            </>
          )}
        </Block>
      </div>

      <section>
        <div className="sec-head"><h2>Vendo / cambio</h2><span className="muted small">{showcase.length}</span></div>
        {offer.length === 0 ? (
          <Empty title="Tu vitrina está vacía" action={<button className="btn" onClick={() => requireAccount() && setPicking(true)}>+ Agregar cartas</button>}>
            Elige las cartas que quieres vender o cambiar. Puedes partir con tus repetidas.
          </Empty>
        ) : (
          <ul className="showcase-list">
            {offer.map(({ it, qty, price }) => (
              <li key={it.id} className="showcase-row">
                <CardFace product={it.product} size="xs" subType={it.sub_type} />
                <div className="showcase-main">
                  <strong>{label(it)}</strong>
                  <span className="muted small">{meta(it)} · {qty} de {it.quantity} en vitrina</span>
                  <div className="row gap wrap">
                    {it.quantity > 1 && (
                      <div className="stepper small-stepper" aria-label="Copias en vitrina">
                        <button type="button" disabled={qty <= 1} onClick={() => setShowcase(it, qty - 1)} aria-label="Una copia menos">−</button>
                        <span className="mono">{qty}</span>
                        <button type="button" disabled={qty >= it.quantity} onClick={() => setShowcase(it, qty + 1)} aria-label="Una copia más">+</button>
                      </div>
                    )}
                    {isPro ? (
                      <label className="inline-price">Precio
                        <input key={it.showcase_price_clp ?? 'ref'} id={'scp-' + it.id} inputMode="numeric" placeholder={String(price)}
                          defaultValue={it.showcase_price_clp ?? ''} onBlur={e => savePrice(it, e.target.value.replace(/\D/g, ''))}
                          onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
                      </label>
                    ) : (
                      <button className="price-lock" onClick={() => openPaywall('showcaseEdit')} aria-label="Poner tu precio (Pro)">
                        <span className="mono">{clp(price)}</span><span className="pro-pill small-pill">PRO</span>
                      </button>
                    )}
                  </div>
                  <PriceRefs product={it.product} sub={it.sub_type} lang={it.language || 'EN'} rate={rate}
                    current={it.showcase_price_clp} onUse={isPro ? v => savePrice(it, String(v)) : null} />
                </div>
                <div className="showcase-actions">
                  <button className="btn small" onClick={() => setSelling({ item: it, quantity: qty, price })}>Vendí</button>
                  <button className="icon-btn" aria-label={`Quitar ${label(it)} de la vitrina`} onClick={async () => { await setShowcase(it, 0); notify('Quitada de la vitrina'); }}>✕</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="sec-head"><h2>Busco</h2><span className="muted small">{wants.length}</span><Link className="link small" to="/mi?tab=deseos">Editar deseos</Link></div>
        {wants.length === 0 ? <p className="muted small">Tus deseos aparecen aquí y en el PDF, con lo que pagas por cada una. Agrégalos con el ♥ en la ficha de cada carta.</p> : (
          <ul className="showcase-list">
            {wants.map(x => (
              <li key={x.product.product_id + x.sub} className="want-row">
                <CardFace product={x.product} size="xs" subType={x.sub} owned={false} />
                <div className="showcase-main">
                  <strong>{cardName(x.product)}</strong>
                  <span className="muted small">{[setTitle(x.product.set), x.product.number, subLabel(x.sub)].filter(Boolean).join(' · ')}</span>
                  {isPro ? (
                    <label className="inline-price">Pago
                      <input key={x.w.offer_price_clp ?? 'ref'} id={'swp-' + x.product.product_id + x.sub} inputMode="numeric" placeholder={String(x.price)}
                        defaultValue={x.w.offer_price_clp ?? ''} onBlur={e => saveWant(x, e.target.value.replace(/\D/g, ''))}
                        onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
                    </label>
                  ) : (
                    <button className="price-lock" onClick={() => openPaywall('showcaseEdit')} aria-label="Poner lo que pagas (Pro)">
                      <span className="mono">{clp(x.price)}</span><span className="pro-pill small-pill">PRO</span>
                    </button>
                  )}
                  <PriceRefs product={x.product} sub={x.sub} lang="EN" rate={rate}
                    current={x.w.offer_price_clp} onUse={isPro ? v => saveWant(x, String(v)) : null} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {trading && <TradeCalc onClose={() => setTrading(false)} />}
      {picking && <Picker items={items} onClose={() => setPicking(false)} add={addToShowcase} valueOf={valueOf} notify={notify} />}
      {selling && <SellSheet preset={[selling]} extra={{ fromShowcase: true }} onClose={() => setSelling(null)} />}
    </>
  );
}

// Precios de referencia de mercado: TCGplayer (Market Price, en dólares × dólar del día) y TCGMatch (Chile, en pesos).
// Con Pro, tocar uno lo usa como tu precio; siempre hay link para revisar el precio en la página.
function PriceRefs({ product, sub, lang, rate, current, onUse }) {
  if (!product || product.custom) return null;
  const tp = (product.prices || []).find(x => x.sub_type === sub && x.market_usd != null) || mainPrice(product);
  const tpUsd = tp?.market_usd != null ? Number(tp.market_usd) : null;
  const tpClp = tpUsd != null ? Math.round(tpUsd * rate) : null;
  const cl = clPrice(product, lang);
  const tmClp = cl?.market_clp != null ? Math.round(Number(cl.market_clp)) : null;
  const chip = (name, value, extra, href) => (
    <span className={'ref-chip' + (current != null && value === Number(current) ? ' on' : '')}>
      {onUse && value != null ? (
        <button type="button" onClick={() => onUse(value)} aria-label={`Usar precio ${name}: ${clp(value)}`}>
          <span className="ref-src">{name}</span><span className="mono">{clp(value)}</span>{extra && <span className="ref-extra">{extra}</span>}
        </button>
      ) : (
        <span className="ref-static"><span className="ref-src">{name}</span><span className="mono">{value != null ? clp(value) : 'sin precio'}</span>{extra && <span className="ref-extra">{extra}</span>}</span>
      )}
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Ver ${name}`}>↗</a>
    </span>
  );
  return (
    <div className="price-refs">
      {chip('TCGplayer', tpClp, tpUsd != null ? usd(tpUsd) : null, tcgplayerUrl(product))}
      {tmClp != null ? chip('TCGMatch', tmClp, null, tcgmatchUrl(product, lang)) : (
        <a className="ref-chip ref-link" href={tcgmatchUrl(product, lang)} target="_blank" rel="noopener noreferrer"><span className="ref-src">TCGMatch</span><span>ver precio ↗</span></a>
      )}
      {onUse && current != null && <button type="button" className="ref-reset" onClick={() => onUse('')}>Quitar mi precio</button>}
    </div>
  );
}

// Elegir varias cartas de tu colección para la vitrina (con atajo para las repetidas)
function Picker({ items, onClose, add, valueOf, notify }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const avail = useMemo(() => items.filter(it => it.quantity > 0 && it.product && !(it.showcase_qty > 0) && it.sealed_status !== 'abierto'), [items]);
  const dupes = avail.filter(it => it.product.kind === 'card' && it.quantity > 1);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return avail.filter(it => !s || label(it).toLowerCase().includes(s) || setTitle(it.product.set).toLowerCase().includes(s) || String(it.product.number || '').includes(s))
      .sort((a, b) => valueOf(b) - valueOf(a)).slice(0, 80);
  }, [avail, q, valueOf]);
  const toggle = id => setSel(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const run = async (chosen, qtyOf) => {
    setBusy(true);
    try { const n = await add(chosen, qtyOf); if (n) notify(`${n} ${n === 1 ? 'carta agregada' : 'cartas agregadas'} a tu vitrina`); onClose(); }
    catch (e) { notify(friendlyError(e.message)); }
    setBusy(false);
  };
  return (
    <Sheet open onClose={onClose} title="Agregar a la vitrina">
      {dupes.length > 0 && (
        <button className="reminder soft dupes-btn" disabled={busy} onClick={() => run(dupes, it => it.quantity - 1)}>
          <span className="reminder-ico" aria-hidden="true">×2</span>
          <span><strong>Agregar mis repetidas ({dupes.length})</strong><span className="small">Ofrece las copias que te sobran y te quedas con una de cada una.</span></span>
        </button>
      )}
      <input id="sc-search" className="search" type="search" placeholder="Busca entre tus cartas y sellados" value={q} onChange={e => setQ(e.target.value)} />
      {list.length === 0 ? <p className="muted">{avail.length ? 'No encontramos eso en tu colección.' : 'Todas tus cartas ya están en la vitrina, o aún no tienes cartas.'}</p> : (
        <ul className="result-list">
          {list.map(it => {
            const on = sel.has(it.id);
            return (
              <li key={it.id}>
                <button className={'result pickable' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggle(it.id)}>
                  <CardFace product={it.product} size="xs" subType={it.sub_type} />
                  <span className="result-main"><span className="result-name">{label(it)}</span><span className="muted small">{meta(it)} · tienes {it.quantity}</span></span>
                  <span className="result-price"><span className="mono small">{clp(valueOf(it))}</span><span className={'pick-dot' + (on ? ' on' : '')} aria-hidden="true">{on ? '✓' : '+'}</span></span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="sheet-cta">
        <button className="btn pw-cta" disabled={!sel.size || busy} onClick={() => run(avail.filter(it => sel.has(it.id)))}>
          {sel.size ? `Agregar ${sel.size} a la vitrina` : 'Elige cartas'}
        </button>
      </div>
    </Sheet>
  );
}
