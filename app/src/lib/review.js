// Pedir una reseña en la tienda en un buen momento (al completar un set o compartir un hit).
// Usa la ventana nativa de Apple / Google (ellas deciden si mostrarla). Máximo una vez cada 4 meses
// y nunca en los primeros 3 días de uso.
import { isNative } from './payments.js';
import { loadPref, savePref } from './format.js';

const DAY = 864e5;
export function markFirstOpen() { if (!loadPref('gp-first-open', '')) savePref('gp-first-open', String(Date.now())); }

export async function maybeAskReview() {
  if (!isNative()) return false;
  const now = Date.now();
  const first = Number(loadPref('gp-first-open', '0')), last = Number(loadPref('gp-review-asked', '0'));
  if (!first || now - first < 3 * DAY || now - last < 120 * DAY) return false;
  savePref('gp-review-asked', String(now));
  try {
    const { InAppReview } = await import('@capacitor-community/in-app-review');
    await InAppReview.requestReview();
    return true;
  } catch { return false; }
}
