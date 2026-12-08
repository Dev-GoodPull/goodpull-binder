// Registro de errores (opcional): se activa solo si VITE_SENTRY_DSN está en .env.
// Protege la privacidad: no envía correos, IPs ni los tokens que vienen en los links de
// confirmación y recuperación de contraseña (#access_token=...).
const DSN = import.meta.env.VITE_SENTRY_DSN;

const cleanUrl = u => { try { const x = new URL(u); x.hash = ''; x.search = ''; return x.href; } catch { return undefined; } };

export async function initMonitoring() {
  if (!DSN) return;
  try {
    const Sentry = await import('@sentry/react');
    Sentry.init({
      dsn: DSN,
      environment: import.meta.env.MODE,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      beforeSend(event) {
        if (event.request) { event.request.url = cleanUrl(event.request.url); delete event.request.cookies; delete event.request.headers; }
        if (event.user) event.user = { id: event.user.id };
        return event;
      },
      beforeBreadcrumb(b) {
        if (b.data?.url) b.data.url = cleanUrl(b.data.url);
        if (b.data?.to) b.data.to = cleanUrl(b.data.to);
        if (b.data?.from) b.data.from = cleanUrl(b.data.from);
        return b;
      },
    });
    window.__gpSentry = Sentry;
  } catch { /* sin registro de errores: la app sigue funcionando */ }
}

// Asocia errores al usuario solo por su id interno (nunca el correo)
export function setMonitoringUser(id) {
  window.__gpSentry?.setUser(id ? { id } : null);
}

// Copia del error para tu resumen diario por Telegram (tabla app_errors).
// Se limpia de datos personales: sin correos, sin links con claves y sin números largos.
let sink = null;
let sentThisSession = 0;
export function setErrorSink(fn) { sink = fn; }

const scrub = s => String(s || '')
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[correo]')
  .replace(/https?:\/\/\S+/g, '[link]')
  .replace(/\b\d{6,}\b/g, '[n]')
  .slice(0, 480);

export function reportError(e, place) {
  window.__gpSentry?.captureException(e);
  if (!sink || sentThisSession >= 5) return; // como máximo 5 por sesión (no llenar la base de datos)
  const msg = scrub(e?.message || e);
  if (!msg || /network|failed to fetch|load failed|sin conexión|offline/i.test(msg)) return; // sin señal no es un error de la app
  sentThisSession++;
  const where = place || (typeof location !== 'undefined' ? location.hash.replace(/[?#].*$|^#/g, '').split('?')[0] : '');
  Promise.resolve(sink(msg, where.slice(0, 200))).catch(() => {});
}

// Errores que nadie atrapó (pantalla en blanco, promesas fallidas)
if (typeof window !== 'undefined') {
  window.addEventListener('error', ev => { if (ev.error) reportError(ev.error); });
  window.addEventListener('unhandledrejection', ev => reportError(ev.reason));
}
