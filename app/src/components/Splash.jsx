import { useEffect, useState } from 'react';
import { BrandLockup } from './ui.jsx';

// Animación del logo al abrir la app (~2 segundos, sobre fondo oscuro): el sobre se rompe, salta la estrella y se pega la etiqueta BINDER.
// Se salta con un toque. Si el teléfono tiene "reducir movimiento", solo aparece el logo y se desvanece.
export default function Splash({ onDone }) {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const t1 = setTimeout(() => setLeaving(true), reduce ? 700 : 2050);
    const t2 = setTimeout(onDone, reduce ? 950 : 2350);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [onDone, reduce]);
  const skip = () => { setLeaving(true); setTimeout(onDone, 160); };
  return (
    <div className={'splash' + (reduce ? ' still' : '') + (leaving ? ' leaving' : '')} onClick={skip} role="presentation" data-testid="splash">
      <div className="splash-stage" aria-hidden="true">
        <div className="splash-pack">
          <img className="splash-pack-top" src="./brand/sobre.webp" alt="" draggable="false" />
          <img className="splash-pack-body" src="./brand/sobre.webp" alt="" draggable="false" />
        </div>
        <svg className="splash-star" viewBox="0 0 100 100"><path d="M50 4l11 30 32 2-25 20 9 31-27-18-27 18 9-31L7 36l32-2z" /></svg>
        <span className="splash-burst" />
        <div className="splash-logo"><BrandLockup width={240} /></div>
      </div>
      <span className="splash-skip">Toca para saltar</span>
    </div>
  );
}
