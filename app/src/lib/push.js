// Notificaciones push (alertas de precio y novedades de drops) con Firebase Cloud Messaging.
// Solo en la app instalada (iPhone / Android). En el navegador no hace nada.
import { platform, isNative } from './payments.js';
import { loadPref, savePref } from './format.js';

const TOKEN_KEY = 'gp-push-token';

async function fm() {
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  return FirebaseMessaging;
}

// Android: canal "Novedades" (el usuario lo ve en los ajustes de notificaciones del celular)
async function ensureChannel(M) {
  if (platform() !== 'android') return;
  try { await M.createChannel({ id: 'novedades', name: 'Novedades', description: 'Alertas de precio y drops GoodPull', importance: 4 }); } catch { /* ya existe */ }
}

// Pide permiso al sistema (se llama desde la bienvenida). Devuelve true si lo concedió.
export async function askPushPermission() {
  if (!isNative()) return false;
  try {
    const M = await fm();
    await ensureChannel(M);
    const r = await M.requestPermissions();
    if (r.receive !== 'granted') return false;
    const { token } = await M.getToken();
    if (token) savePref(TOKEN_KEY, token);
    return true;
  } catch { return false; }
}

// Asocia el celular a la cuenta (se llama al iniciar sesión). Si cambia el token, lo actualiza.
export async function syncPushToken(backend) {
  if (!isNative()) return;
  try {
    const M = await fm();
    const perm = await M.checkPermissions();
    if (perm.receive !== 'granted') return;
    await ensureChannel(M);
    const { token } = await M.getToken();
    if (!token) return;
    savePref(TOKEN_KEY, token);
    await backend.registerPushToken(token, platform());
  } catch { /* sin Firebase configurado todavía: no pasa nada */ }
}

// Al tocar una notificación: abre Novedades (iPhone: sin links de compra; ver guía de Apple)
export async function onPushOpened(handler) {
  if (!isNative()) return () => {};
  try {
    const M = await fm();
    const l1 = await M.addListener('notificationActionPerformed', e => handler(e.notification?.data || {}));
    const l2 = await M.addListener('notificationReceived', e => handler(e.notification?.data || {}, true));
    return () => { l1.remove(); l2.remove(); };
  } catch { return () => {}; }
}

export const pushTokenSaved = () => Boolean(loadPref(TOKEN_KEY, ''));
