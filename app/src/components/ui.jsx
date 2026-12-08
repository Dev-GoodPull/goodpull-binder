import { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { rarityTone } from '../lib/format.js';
import { APP_NAME } from '../lib/brand.js';
import { setCode, setSymbolUrl } from '../lib/catalog.js';

export function Sheet({ open, onClose, title, children, footer }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onKey = e => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Progress({ value, max, label }) {
  const p = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={'progress' + (p >= 100 ? ' done' : '')} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-label={label}>
      <span style={{ width: p + '%' }} />
    </div>
  );
}

export function Ring({ value, max, size = 76 }) {
  const p = max ? Math.min(1, value / max) : 0;
  const r = (size - 12) / 2, c = 2 * Math.PI * r;
  return (
    <svg className={'ring' + (p >= 1 ? ' done' : '')} width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${Math.round(p * 100)}% completo`}>
      <circle cx={size / 2} cy={size / 2} r={r + 5} className="ring-outline" />
      <circle cx={size / 2} cy={size / 2} r={r - 5} className="ring-outline" />
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-fill" strokeDasharray={`${c * p} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle">{Math.floor(p * 100)}%</text>
    </svg>
  );
}

export function Sparkline({ points, height = 56 }) {
  if (!points || points.length < 2) return null;
  const w = 300, h = height, pad = 4;
  const ys = points.map(p => p.y), min = Math.min(...ys), max = Math.max(...ys), span = max - min || 1;
  const x = i => pad + (i / (points.length - 1)) * (w - pad * 2);
  const y = v => h - pad - ((v - min) / span) * (h - pad * 2);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="Evolución del valor">
      <path d={`${d} L${x(points.length - 1)},${h} L${x(0)},${h} Z`} className="spark-area" />
      <path d={d} className="spark-line" vectorEffect="non-scaling-stroke" />
      <circle cx={x(points.length - 1)} cy={y(last.y)} r="3.5" className="spark-dot" />
    </svg>
  );
}

export function RarityDot({ rarity }) {
  return <span className={'rdot r-' + rarityTone(rarity)} title={rarity || ''} aria-hidden="true" />;
}

export function TabBar() {
  const tabs = [
    ['/', 'Inicio', 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
    ['/sets', 'Colecciones', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],
    ['/mi', 'Mi colección', 'M9 3h10a1 1 0 0 1 1 1v13M5 7h10a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z'],
    ['/compras', 'Movimientos', 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4'],
    ['/cuenta', 'Cuenta', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'],
  ];
  return (
    <nav className="tabbar" aria-label="Secciones">
      {tabs.map(([to, label, d]) => (
        <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => 'tab' + (isActive ? ' on' : '')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

// Interruptor estilo GoodPull: grande, con borde de tinta, sombra dura, ✓ en la perilla y texto Activado / Desactivado
export function Switch({ id, checked, onChange, title, children, pro = false }) {
  return (
    <label className={'switch-row' + (checked ? ' is-on' : '')} htmlFor={id}>
      <span className="switch-text">
        <strong>{title}{pro && <span className="pro-pill small-pill">PRO</span>}</strong>
        {children && <span className="muted small">{children}</span>}
      </span>
      <span className="switch-ctl">
        <input id={id} type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
        <span className="switch-track" aria-hidden="true"><span className="switch-knob">{checked ? '✓' : ''}</span></span>
        <span className="switch-state" aria-hidden="true">{checked ? 'Activado' : 'Desactivado'}</span>
      </span>
    </label>
  );
}

// Fila de opciones que se desliza de lado (filtros del set, de Mi colección…)
export function ChipRow({ label, children }) {
  return <div className="chip-row" role="toolbar" aria-label={label}>{children}</div>;
}
export function Chip({ on, onClick, children, ...rest }) {
  return <button type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick} {...rest}>{children}</button>;
}

// Símbolo de la expansión (de TCGdex). Si no hay, muestra el código del set en una placa.
export function SetSymbol({ set, size = 34 }) {
  const [broken, setBroken] = useState(false);
  const url = !broken ? setSymbolUrl(set) : null;
  const code = setCode(set) || (set?.abbreviation || '').slice(0, 5) || (set?.name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase();
  return (
    <span className="set-symbol" style={{ width: size, height: size }} aria-hidden="true">
      {url ? <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} /> : <span className="set-symbol-code">{code}</span>}
    </span>
  );
}

// Bloque que se abre y cierra (Cuenta)
export function Block({ title, summary, children, open = false, id }) {
  return (
    <details className="block" open={open} id={id}>
      <summary><span className="block-title">{title}</span>{summary && <span className="block-sum muted small">{summary}</span>}<span className="block-chev" aria-hidden="true" /></summary>
      <div className="block-body">{children}</div>
    </details>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="empty">
      <div className="empty-sleeve" aria-hidden="true" />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

export function ScanIcon() {
  return (
    <svg className="scan-ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10" />
    </svg>
  );
}

// Ícono de la marca: el sobre GoodPull (archivo original de la marca)
export function LogoMark({ size = 40, title }) {
  return <img className="logo-mark" src="./brand/sobre.webp" width={Math.round(size * 0.81)} height={size} alt={title || ''} aria-hidden={title ? undefined : 'true'} draggable="false" />;
}

// Logo GoodPull Binder (opción A): el logo GoodPull con la etiqueta BINDER. Cambia solo en modo oscuro.
export function BrandLockup({ width = 170, className = '' }) {
  return (
    <span className={'lockup ' + className} style={{ width }} role="img" aria-label={APP_NAME}>
      <img className="lockup-light" src="./brand/logo.webp" alt="" draggable="false" />
      <img className="lockup-dark" src="./brand/logo-dark.webp" alt="" draggable="false" />
      <span className="lockup-tag" aria-hidden="true" style={{ fontSize: Math.max(9, width * 0.075) }}>BINDER</span>
    </span>
  );
}

// Campana de novedades con el número de avisos sin leer
export function Bell({ count = 0 }) {
  return (
    <Link to="/novedades" className="bell" aria-label={count ? `Novedades: ${count} sin leer` : 'Novedades'}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" /></svg>
      {count > 0 && <span className="bell-count">{count > 9 ? '9+' : count}</span>}
    </Link>
  );
}

// Ícono de compartir (al lado del título del set)
export function ShareIcon() {
  return (
    <svg className="share-ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </svg>
  );
}
