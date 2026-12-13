// Tema de la app: 'auto' sigue al teléfono; 'light' y 'dark' lo fijan.
const KEY = 'gp-theme';
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

export function getTheme() {
  try { const t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : 'auto'; } catch { return 'auto'; }
}
export const isDark = (t = getTheme()) => t === 'dark' || (t === 'auto' && !!mq?.matches);

export function applyTheme(t = getTheme()) {
  const root = document.documentElement;
  if (t === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', t);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark(t) ? '#121212' : '#F2ECE1');
}

export function setTheme(t) {
  try { if (t === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* sin almacenamiento */ }
  applyTheme(t);
}

// Si está en automático y el teléfono cambia de modo, actualiza la barra del sistema
mq?.addEventListener?.('change', () => { if (getTheme() === 'auto') applyTheme('auto'); });
