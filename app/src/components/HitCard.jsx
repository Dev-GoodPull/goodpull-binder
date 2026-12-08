import { useState } from 'react';
import { CardFace, foilKind } from './CardFace.jsx';
import { BrandLockup } from './ui.jsx';
import { clp } from '../lib/format.js';
import { cardName, dexImageUrl, setTitle } from '../lib/catalog.js';
import { useStore } from '../lib/store.jsx';
import { maybeAskReview } from '../lib/review.js';

// "¡GOOD PULL!": la mejor carta que salió al abrir un producto. Se ve en la app y se comparte como historia de Instagram.
export default function HitCard({ hit, sub, product, valueClp }) {
  const { notify } = useStore();
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    setSharing(true);
    try {
      const [{ renderHitImage }, { shareFile }] = await Promise.all([import('../lib/shareImage.js'), import('../lib/share.js')]);
      const big = u => (u ? u.replace(/_(200|400)w\./, '_1000w.') : null);
      const blob = await renderHitImage({
        card: { urls: [big(hit.image_url), dexImageUrl(hit, 'high')], name: cardName(hit), number: hit.number, rarity: hit.rarity, foil: !!foilKind(hit, sub) },
        product: product ? { name: product.name, urls: [product.image_url] } : null,
        valueClp, setName: hit.set ? setTitle(hit.set) : '',
      });
      await shareFile(`goodpull-${String(hit.product_id)}.png`, blob, { title: '¡Good pull!', text: `¡Good pull! ${cardName(hit)} · GoodPull Binder @goodpull.cl` });
      setTimeout(() => maybeAskReview(), 1500);
    } catch (er) { if (er?.name !== 'AbortError') notify('No se pudo crear la imagen'); }
    setSharing(false);
  };
  return (
    <div className="hit">
      <div className="hit-rays" aria-hidden="true" />
      <p className="hit-title">¡GOOD PULL!</p>
      <div className="hit-card">
        <CardFace product={hit} size="lg" subType={sub} tilt />
        {valueClp > 0 && <span className="hit-value">VALE {clp(valueClp)}</span>}
      </div>
      <p className="hit-name">{cardName(hit)}</p>
      <p className="mono small muted">{hit.set ? setTitle(hit.set) : ''}{hit.number ? ` · ${hit.number}` : ''}{hit.rarity ? ` · ${hit.rarity}` : ''}</p>
      {product && (
        <div className="hit-from">
          <CardFace product={product} size="xs" />
          <span><span className="k">Salió de</span><strong>{product.name}</strong></span>
        </div>
      )}
      <div className="hit-brand"><BrandLockup width={120} /></div>
      <button className="btn pw-cta" disabled={sharing} onClick={share}>{sharing ? 'Creando imagen…' : 'Compartir historia'}</button>
    </div>
  );
}
