import { useRef, useState } from 'react';
import { rarityTone, safeUrl } from '../lib/format.js';
import { cardName, dexImageUrl } from '../lib/catalog.js';

// ¿Esta carta (en esta variante) es brillante?
export function foilKind(product, subType) {
  if (!product || product.kind === 'sealed') return null;
  const st = (subType || '').toLowerCase();
  if (st.includes('reverse')) return 'reverse';
  if (st.includes('holo')) return 'holo';
  const tone = rarityTone(product.rarity);
  if (['holo', 'ir', 'sir', 'gold'].includes(tone)) return tone === 'gold' ? 'gold' : 'holo';
  return null;
}

const sized = (url, size) => {
  if (!url) return null;
  const w = size === 'xs' ? '200w' : size === 'xl' ? '1000w' : '400w';
  return url.replace(/_(200|400|1000)w\.(jpg|png)$/, `_${w}.$2`);
};

/**
 * Frente de una carta.
 * - La tienes: a todo color; si es holo/reverse, con brillo holográfico.
 * - No la tienes: en blanco y negro.
 * Usa la foto de TCGplayer; si falla, la de TCGdex (respaldo); si tampoco hay, dibuja la carta con sus datos.
 * pop = recién agregada: pasa de gris a color con un destello holo.
 */
export function CardFace({ product, owned = true, size = 'md', subType, tilt = false, tag = null, pop = false }) {
  const [attempt, setAttempt] = useState(0); // 0 = TCGplayer · 1 = TCGdex · 2 = dibujada
  const ref = useRef(null);
  const tone = product.kind === 'sealed' ? 'sealed' : rarityTone(product.rarity);
  const foil = owned ? foilKind(product, subType) : null;
  const primary = sized(safeUrl(product.image_url), size);
  const backup = dexImageUrl(product, size === 'lg' || size === 'xl' ? 'high' : 'low');
  const img = attempt === 0 ? (primary || backup) : attempt === 1 && primary ? backup : null;
  const fail = () => setAttempt(a => (a === 0 && primary && backup ? 1 : 2));

  // Inclinación y reflejo que siguen al dedo o al mouse (solo en la ficha grande)
  const move = e => {
    if (!tilt || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    ref.current.style.setProperty('--mx', `${x * 100}%`);
    ref.current.style.setProperty('--my', `${y * 100}%`);
    ref.current.style.setProperty('--rx', `${(0.5 - y) * 14}deg`);
    ref.current.style.setProperty('--ry', `${(x - 0.5) * 18}deg`);
    ref.current.classList.add('active');
  };
  const leave = () => ref.current?.classList.remove('active');

  const cls = [
    'face', `face-${size}`, `t-${tone}`,
    owned ? 'owned' : 'missing',
    foil ? `foil foil-${foil}` : '',
    tilt ? 'tilt' : '',
    img ? 'has-img' : '',
    pop ? 'just-added' : '',
  ].join(' ');

  return (
    <div className={cls} ref={ref} onPointerMove={tilt ? move : undefined} onPointerLeave={tilt ? leave : undefined}>
      {img ? (
        <img src={img} alt={product.name} loading="lazy" decoding="async" onError={fail} />
      ) : (
        <div className="face-drawn">
          <span className="face-num">{product.kind === 'sealed' ? 'SELLADO' : product.number || '—'}</span>
          <span className="face-name">{product.kind === 'sealed' ? product.name : cardName(product)}</span>
          <span className="face-rar">{product.kind === 'sealed' ? '' : product.rarity}</span>
        </div>
      )}
      {foil && <span className="shine" aria-hidden="true" />}
      {pop && <span className="pop-flash" aria-hidden="true" />}
      {tilt && <span className="glare" aria-hidden="true" />}
      {tag && <span className={'face-tag' + (foilKind(product, subType) ? ' foil-tag' : '')}>{tag}</span>}
    </div>
  );
}
