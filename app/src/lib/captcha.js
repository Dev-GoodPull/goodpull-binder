// CAPTCHA (opcional) con Cloudflare Turnstile: se activa si VITE_TURNSTILE_SITE_KEY está en .env
// y además activas CAPTCHA en Supabase → Authentication → Attack Protection.
export const CAPTCHA_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';

let loading = null;
export function loadTurnstile() {
  if (!CAPTCHA_KEY) return Promise.resolve(null);
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => { loading = null; reject(new Error('No se pudo cargar la verificación')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}
