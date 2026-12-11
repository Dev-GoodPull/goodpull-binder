import { CONFIG } from './config.js';
import { platform } from './payments.js';

// Links legales y de soporte. Apple y Google exigen términos y privacidad visibles.
// Con dominio configurado (goodpull.config.json → domain) se usan las páginas publicadas;
// sin dominio, las copias incluidas en la app (public/legal/).
const SITE = CONFIG.domain ? `https://${CONFIG.domain.replace(/^https?:\/\//, '').replace(/\/$/, '')}` : '';
export const LEGAL = {
  terms: SITE ? `${SITE}/terminos.html` : './legal/terminos.html',
  privacy: SITE ? `${SITE}/privacidad.html` : './legal/privacidad.html',
  supportPage: SITE ? `${SITE}/soporte.html` : './legal/soporte.html',
  deleteAccount: SITE ? `${SITE}/eliminar-cuenta.html` : './legal/eliminar-cuenta.html',
  support: CONFIG.supportEmail || '',
  site: SITE,
};

// Redes (Cuenta → Síguenos). En iPhone la web es la de soporte y legal (sin tienda: regla de Apple).
const host = h => String(h || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
export const SOCIAL = {
  instagram: CONFIG.social?.instagram ? { handle: '@' + CONFIG.social.instagram.replace(/^@/, ''), url: `https://www.instagram.com/${CONFIG.social.instagram.replace(/^@/, '')}/` } : null,
  web() {
    const h = host(platform() === 'ios' ? CONFIG.social?.webIos : CONFIG.social?.webAndroid);
    return h ? { label: h, url: `https://${h}` } : null;
  },
};

// Traduce errores técnicos a mensajes claros (y no expone detalles internos)
export function friendlyError(message) {
  const m = String(message ?? '');
  if (/invalid login/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/email not confirmed/i.test(m)) return 'Confirma tu correo antes de entrar. Revisa tu bandeja (y spam).';
  if (/already registered|already been registered/i.test(m)) return 'Ya existe una cuenta con ese correo. Inicia sesión o recupera tu contraseña.';
  if (/password.*(at least|short|weak)|weak password/i.test(m)) return 'La contraseña es muy débil. Usa al menos 8 caracteres, mezclando letras y números.';
  if (/rate limit|too many|security purposes/i.test(m)) return 'Demasiados intentos. Espera unos minutos y vuelve a intentar.';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Sin conexión. Revisa tu internet e intenta de nuevo.';
  if (/PLAN_LIMIT/.test(m)) return 'Llegaste al límite del plan gratis.';
  if (/violates check constraint/i.test(m)) return 'Algún dato no es válido (texto muy largo o número fuera de rango).';
  if (/JWT|session|not authenticated|No autenticado/i.test(m)) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
  return 'Algo salió mal. Intenta de nuevo en un momento.';
}
