// Pagos de la suscripción Pro: SOLO dentro de la app (compra de Apple / Google con RevenueCat).
// Cuando el pago se confirma, RevenueCat avisa a supabase/functions/revenuecat-webhook, que activa el plan.

const KEYS = {
  ios: import.meta.env.VITE_REVENUECAT_IOS_KEY || '',
  android: import.meta.env.VITE_REVENUECAT_ANDROID_KEY || '',
};

export const platform = () => window.Capacitor?.getPlatform?.() || 'web';
export const isNative = () => platform() !== 'web';

let configured = false;
async function rc(userId) {
  const { Purchases } = await import('@revenuecat/purchases-capacitor');
  if (!configured) {
    const apiKey = KEYS[platform()];
    if (!apiKey) throw new Error('Pagos aún no configurados en esta app.');
    await Purchases.configure({ apiKey, appUserID: userId });
    configured = true;
  }
  return Purchases;
}

export function paymentsAvailable() {
  return isNative() && Boolean(KEYS[platform()]);
}

// Paquetes (mensual / anual) con su precio en la moneda de la tienda, y si incluyen prueba gratis
export async function loadPackages(userId) {
  if (!isNative()) return [];
  const Purchases = await rc(userId);
  const offerings = await Purchases.getOfferings();
  return offerings.current?.availablePackages || [];
}

export async function buy({ userId, pkg }) {
  if (!isNative()) throw new Error('Pro se compra desde la app en tu celular.');
  if (!pkg) throw new Error('Pagos aún no configurados en esta app.');
  const Purchases = await rc(userId);
  await Purchases.purchasePackage({ aPackage: pkg });
}

export async function restore(userId) {
  if (!isNative()) return;
  const Purchases = await rc(userId);
  await Purchases.restorePurchases();
}
