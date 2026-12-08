import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { fmtDate, safeUrl } from '../lib/format.js';
import { platform } from '../lib/payments.js';
import { Empty } from '../components/ui.jsx';

// Novedades: alertas de precio (personales) y avisos de drops GoodPull.
// En iPhone los avisos de drops no llevan link de compra (regla de Apple); en Android sí pueden llevar el link a la web.
export default function News() {
  const { notifications, announcements, markAllSeen, notifyPrefs, user } = useStore();
  useEffect(() => { markAllSeen(); /* al abrir, todo queda visto */ }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const showLinks = platform() === 'android';
  const list = [
    ...notifications.map(n => ({ ...n, type: 'alert' })),
    ...announcements.map(a => ({ ...a, type: 'drop' })),
  ].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  return (
    <main className="page">
      <header className="page-head">
        <h1>Novedades</h1>
        <p className="muted">Alertas de precio de tus deseos y avisos de drops GoodPull.</p>
      </header>
      {list.length === 0 ? (
        <Empty title="Sin novedades por ahora">
          {user && !notifyPrefs.notify_drops ? 'Puedes activar los avisos de drops GoodPull en Cuenta → Notificaciones.' : 'Cuando haya algo nuevo, lo verás aquí.'}
        </Empty>
      ) : (
        <ul className="news-list">
          {list.map(n => (
            <li key={n.type + n.id} className={'news ' + n.type + (n.type === 'alert' && !n.read_at ? ' unread' : '')}>
              <span className="news-tag">{n.type === 'alert' ? 'Alerta de precio' : 'Drop GoodPull'}</span>
              <h2>{n.title}</h2>
              {n.body && <p>{n.body}</p>}
              <p className="muted small">{fmtDate(String(n.starts_at || n.created_at).slice(0, 10))}</p>
              {n.type === 'alert' && <Link className="btn small ghost" to="/mi?tab=deseos">Ver mis deseos</Link>}
              {n.type === 'drop' && showLinks && safeUrl(n.url) && <a className="btn small ghost" href={safeUrl(n.url)} target="_blank" rel="noreferrer">Ver en la web ↗</a>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
