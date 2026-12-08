import { useEffect, useRef } from 'react';
import { CAPTCHA_KEY, loadTurnstile } from '../lib/captcha.js';

// Verificación anti-bots. Entrega el token con onToken; se reinicia con cada cambio de "resetKey".
export default function Captcha({ onToken, resetKey }) {
  const box = useRef(null);
  useEffect(() => {
    if (!CAPTCHA_KEY) return;
    let id = null, alive = true;
    loadTurnstile().then(ts => {
      if (!alive || !ts || !box.current) return;
      id = ts.render(box.current, {
        sitekey: CAPTCHA_KEY, language: 'es', theme: 'auto',
        callback: t => onToken(t), 'expired-callback': () => onToken(null), 'error-callback': () => onToken(null),
      });
    }).catch(() => onToken(null));
    return () => { alive = false; if (id != null) window.turnstile?.remove(id); };
  }, [onToken, resetKey]);
  if (!CAPTCHA_KEY) return null;
  return <div ref={box} className="span2 captcha" />;
}
