import { useEffect, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { clp, fmtDate } from '../lib/format.js';
import { Block, Segmented, Sheet, Switch } from '../components/ui.jsx';
import { LegalLinks } from './Login.jsx';
import { LEGAL, SOCIAL, friendlyError } from '../lib/legal.js';
import { APP_NAME, DISCLAIMER, PRO_NAME } from '../lib/brand.js';
import { buildExport, saveFile } from '../lib/export.js';
import { askPushPermission } from '../lib/push.js';
import CsvImport from '../components/CsvImport.jsx';
import { getTheme, setTheme } from '../lib/theme.js';

const LANG_NAME = { EN: 'inglés', ES: 'español', JP: 'japonés', PT: 'portugués' };

export default function Account() {
  const {
    backend, user, setGuest, fx, notify, reload, items, wishlist, valueOf, priceSource, setPriceSource, defaultLang, setDefaultLang,
    isPro, openPaywall, setPlan, purchases, sales, limits, scanStatus, notifyPrefs, setNotifyPrefs, requireAccount,
  } = useStore();
  const [last, setLast] = useState(null);
  const [theme, setThemeState] = useState(getTheme);
  const changeTheme = t => { setTheme(t); setThemeState(t); };
  const [confirm, setConfirm] = useState(false);
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState(null); // { kind, message, contact }
  const [sending, setSending] = useState(false);
  const web = SOCIAL.web();
  const sendFeedback = async e => {
    e.preventDefault();
    if (feedback.message.trim().length < 3) return notify('Escribe tu mensaje');
    if (!requireAccount('Crea tu cuenta gratis para enviarnos sugerencias.')) return;
    setSending(true);
    try { await backend.sendFeedback(feedback); setFeedback(null); notify('¡Gracias! Lo recibimos'); }
    catch { notify('No se pudo enviar. Revisa tu conexión e intenta de nuevo.'); }
    setSending(false);
  };

  useEffect(() => { backend.lastPriceUpdate().then(setLast).catch(() => {}); }, [backend]);

  const toggle = async (k, v) => {
    await setNotifyPrefs({ [k]: v });
    if (v) await askPushPermission();
    notify(v ? 'Notificaciones activadas' : 'Notificaciones desactivadas');
  };

  return (
    <main className="page">
      <header className="page-head"><h1>Cuenta</h1></header>

      <section className="panel">
        {user ? (
          <>
            <h2>{backend.demo ? 'Modo demo' : user.email}</h2>
            <p className="muted small">
              {backend.demo
                ? 'Los datos viven solo en este dispositivo. Conecta la base de datos (ver guía) para tener tu cuenta y precios reales todos los días.'
                : 'Tu colección se guarda en tu cuenta y la ves igual en cualquier celular.'}
            </p>
            <button className="btn ghost" onClick={() => backend.signOut()}>Cerrar sesión</button>
          </>
        ) : (
          <>
            <h2>Estás explorando sin cuenta</h2>
            <p className="muted small">Crea tu cuenta gratis para guardar tu colección, tus compras y tus deseos.</p>
            <button className="btn" onClick={() => setGuest(false)}>Crear cuenta o entrar</button>
          </>
        )}
      </section>

      {user && (
        <div className={'blocks plan-block' + (isPro ? ' is-pro' : '')}>
          <Block title="Tu plan" open={!isPro} summary={<span className={isPro ? 'pro-pill' : 'free-pill'}>{isPro ? 'PRO' : 'GRATIS'}</span>}>
            {isPro ? (
              <p className="muted small">Tienes todo ilimitado. Gracias por apoyar la app.</p>
            ) : (
              <dl className="kv">
                <dt>Compras</dt><dd>{purchases.length} de {limits.purchases}</dd>
                <dt>Ventas</dt><dd>{sales.length} de {limits.sales}</dd>
                <dt>Escaneos de prueba</dt><dd>{scanStatus.used} de {scanStatus.limit ?? limits.scansTrial}</dd>
              </dl>
            )}
            {!isPro && <button className="btn" onClick={() => openPaywall()}>Ver {PRO_NAME}</button>}
            {backend.demo && isPro && (
              <button className="btn ghost" onClick={async () => { await backend.setDemoPlan('free'); setPlan('free'); notify('Volviste al plan gratis (demo)'); }}>
                Volver al plan gratis (demo)
              </button>
            )}
            {!backend.demo && isPro && <p className="muted small">Para cancelar, hazlo desde la configuración de suscripciones de tu App Store o Google Play.</p>}
          </Block>
        </div>
      )}

      <div className="blocks">
        <Block title="Notificaciones" summary={[notifyPrefs.notify_price && 'Alertas', notifyPrefs.notify_drops && 'Drops'].filter(Boolean).join(' · ') || 'Desactivadas'}>
          <Switch id="ac-alerts" checked={notifyPrefs.notify_price} onChange={v => toggle('notify_price', v)} title="Alertas de precio" pro={!isPro}>
            Cuando una carta de tus deseos llega a tu precio objetivo.
          </Switch>
          <Switch id="ac-drops" checked={notifyPrefs.notify_drops} onChange={v => toggle('notify_drops', v)} title="Novedades de drops GoodPull">
            Avisos de nuevos drops de nuestra marca. Máximo 3 por semana.
          </Switch>
          <p className="muted small">Si no te llegan, revisa que las notificaciones de {APP_NAME} estén permitidas en la configuración de tu teléfono.</p>
        </Block>

        <Block title="Apariencia" summary={theme === 'auto' ? 'Automático' : theme === 'dark' ? 'Oscuro' : 'Claro'}>
          <Segmented label="Tema" value={theme} onChange={changeTheme}
            options={[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']]} />
          <p className="muted small">En automático, la app se pone oscura o clara igual que tu teléfono.</p>
        </Block>

        <Block title="Precios e idioma" summary={`${priceSource === 'cl' ? 'Chile (TCGMatch)' : 'TCGplayer'} · ${LANG_NAME[defaultLang]}`}>
          <p className="small"><strong>Valorizar mi colección con</strong></p>
          <Segmented label="Fuente de precios" value={priceSource} onChange={v => { setPriceSource(v); notify(v === 'cl' ? 'Usando precio Chile (TCGMatch)' : 'Usando TCGplayer'); }}
            options={[['cl', 'Chile (TCGMatch)'], ['usd', 'TCGplayer']]} />
          <p className="muted small">
            {priceSource === 'cl'
              ? 'Cada carta usa el precio de TCGMatch en el idioma de tu copia (español, inglés…). Si una carta aún no tiene precio Chile, se usa TCGplayer convertido a pesos.'
              : 'Todas las cartas usan el precio de mercado de TCGplayer convertido con el dólar del día.'}
          </p>
          <p className="small"><strong>Idioma en que coleccionas</strong></p>
          <Segmented label="Idioma principal" value={defaultLang} onChange={v => { setDefaultLang(v); notify('Las cartas nuevas se agregarán en ' + LANG_NAME[v]); }}
            options={[['EN', 'Inglés'], ['ES', 'Español'], ['JP', 'Japonés'], ['PT', 'Port.']]} />
          <p className="muted small">
            {defaultLang === 'ES' ? 'Verás los nombres oficiales en español de colecciones y cartas (cuando existen) y el nombre en inglés de apoyo. ' : ''}
            Se usa al agregar con el + o el escáner, y para mostrar precios.
          </p>
          <dl className="kv">
            <dt>Fuentes</dt><dd>TCGMatch (Chile) · TCGplayer (EE.UU.)</dd>
            <dt>Última actualización</dt><dd>{last ? fmtDate(last) : '—'}</dd>
            <dt>Dólar usado</dt><dd>{clp(fx.usd_clp)}{fx.day ? ` (${fmtDate(fx.day)})` : ''}</dd>
          </dl>
        </Block>

        <Block title="Tus datos" summary="Importar o descargar">
          <p className="muted small">Trae tu colección desde otra app o planilla, o descárgala para respaldarla.</p>
          <div className="row gap wrap">
            <button className="btn ghost" onClick={() => requireAccount() && setImporting(true)}>Importar desde CSV {!isPro && <span className="pro-pill small-pill">PRO</span>}</button>
            {user && (
              <button className="btn ghost" onClick={async () => {
                try { await saveFile(`goodpull-binder-${new Date().toISOString().slice(0, 10)}.csv`, buildExport({ items, purchases, sales, wishlist }, valueOf)); }
                catch { notify('No se pudo generar el archivo'); }
              }}>Descargar mis datos</button>
            )}
          </div>
        </Block>
      </div>

      {(SOCIAL.instagram || web) && (
        <section className="panel follow">
          <h2>Síguenos</h2>
          <p className="muted small">Novedades, drops y los mejores pulls de la comunidad.</p>
          <div className="follow-links">
            {SOCIAL.instagram && (
              <a className="follow-link ig" href={SOCIAL.instagram.url} target="_blank" rel="noreferrer">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" /></svg>
                <span><strong>Instagram</strong><span className="small">{SOCIAL.instagram.handle}</span></span>
              </a>
            )}
            {web && (
              <a className="follow-link" href={web.url} target="_blank" rel="noreferrer">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></svg>
                <span><strong>Web</strong><span className="small">{web.label}</span></span>
              </a>
            )}
          </div>
        </section>
      )}

      {user && (
        <section className="panel">
          <h2>{backend.demo ? 'Reiniciar demo' : 'Eliminar cuenta'}</h2>
          <p className="muted small">{backend.demo ? 'Borra todo lo que agregaste en este dispositivo.' : 'Borra tu cuenta y toda tu colección de forma permanente. Si pagas Pro, cancela también la suscripción en tu App Store o Google Play: eliminar la cuenta no la cancela.'}</p>
          {confirm ? (
            <div className="row gap">
              <button className="btn danger" onClick={async () => {
                try { await backend.deleteAccount(); notify(backend.demo ? 'Demo reiniciada' : 'Cuenta eliminada'); setConfirm(false); reload(); }
                catch (e) { notify(friendlyError(e.message)); }
              }}>Sí, borrar todo</button>
              <button className="btn ghost" onClick={() => setConfirm(false)}>Cancelar</button>
            </div>
          ) : (
            <button className="btn ghost danger" onClick={() => setConfirm(true)}>{backend.demo ? 'Borrar datos' : 'Eliminar mi cuenta'}</button>
          )}
        </section>
      )}

      <section className="panel">
        <h2>Ayuda y legal</h2>
        <div className="row gap wrap">
          <button className="btn small" onClick={() => setFeedback({ kind: 'sugerencia', message: '', contact: user && !backend.demo ? user.email || '' : '' })}>Enviar sugerencia</button>
          <button className="btn small ghost" onClick={() => setFeedback({ kind: 'problema', message: '', contact: user && !backend.demo ? user.email || '' : '' })}>Reportar un problema</button>
        </div>
        {LEGAL.support && <p className="small">Soporte: <a className="link mono" href={`mailto:${LEGAL.support}`}>{LEGAL.support}</a></p>}
        <LegalLinks className="row gap wrap small" support />
        <p className="muted small">{DISCLAIMER} Los precios son referencias informativas.</p>
      </section>

      {importing && <CsvImport onClose={() => setImporting(false)} />}
      <Sheet open={!!feedback} onClose={() => setFeedback(null)} title={feedback?.kind === 'problema' ? 'Reportar un problema' : 'Enviar sugerencia'}>
        {feedback && (
          <form className="form-grid" onSubmit={sendFeedback}>
            <div className="span2"><Segmented label="Tipo" value={feedback.kind} onChange={k => setFeedback({ ...feedback, kind: k })} options={[['sugerencia', 'Sugerencia'], ['problema', 'Problema']]} /></div>
            <label className="span2">{feedback.kind === 'problema' ? '¿Qué pasó? ¿Qué estabas haciendo?' : '¿Qué te gustaría que mejoremos?'}
              <textarea id="fb-msg" rows={5} maxLength={1000} required value={feedback.message} onChange={e => setFeedback({ ...feedback, message: e.target.value })}
                placeholder={feedback.kind === 'problema' ? 'Ej: al abrir un set la app se queda cargando' : 'Ej: me gustaría ver el precio en JP'} />
            </label>
            <label className="span2">Correo para responderte (opcional)
              <input id="fb-contact" type="email" maxLength={120} value={feedback.contact} onChange={e => setFeedback({ ...feedback, contact: e.target.value })} />
            </label>
            <p className="muted small span2">Lo lee directamente el equipo de GoodPull. No incluyas claves ni datos de pago.</p>
            <button className="btn span2" type="submit" disabled={sending}>{sending ? 'Enviando…' : 'Enviar'}</button>
          </form>
        )}
      </Sheet>
    </main>
  );
}
