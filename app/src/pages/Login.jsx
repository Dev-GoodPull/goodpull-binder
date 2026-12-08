import { useCallback, useState } from 'react';
import Captcha from '../components/Captcha.jsx';
import { CAPTCHA_KEY } from '../lib/captcha.js';
import { useStore } from '../lib/store.jsx';
import { LEGAL, friendlyError } from '../lib/legal.js';
import { BrandLockup } from '../components/ui.jsx';
import { TAGLINE } from '../lib/brand.js';

export function LegalLinks({ className = 'row gap wrap center small', support = false }) {
  if (!LEGAL.terms && !LEGAL.privacy) return null;
  return (
    <p className={className}>
      {LEGAL.terms && <a className="link" href={LEGAL.terms} target="_blank" rel="noreferrer">Términos de uso</a>}
      {LEGAL.privacy && <a className="link" href={LEGAL.privacy} target="_blank" rel="noreferrer">Política de privacidad</a>}
      {support && <a className="link" href={LEGAL.supportPage} target="_blank" rel="noreferrer">Soporte</a>}
    </p>
  );
}

export default function Login() {
  const { backend, setGuest, setRecovery } = useStore();
  const [mode, setMode] = useState('in'); // in | up | reset | code
  const [codeFor, setCodeFor] = useState('signup'); // signup | recovery
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [accept, setAccept] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const onToken = useCallback(t => setCaptcha(t), []);

  const askCode = (forWhat, text) => { setCodeFor(forWhat); setCode(''); setMode('code'); setMsg({ ok: true, text }); };

  const submit = async e => {
    e.preventDefault(); setMsg(null);
    if (mode === 'up' && !accept) { setMsg({ ok: false, text: 'Para crear tu cuenta debes aceptar los términos.' }); return; }
    if (mode !== 'code' && CAPTCHA_KEY && !captcha) { setMsg({ ok: false, text: 'Completa la verificación de seguridad.' }); return; }
    setBusy(true);
    try {
      if (mode === 'in') await backend.signIn(email.trim(), password, captcha);
      else if (mode === 'up') {
        const r = await backend.signUp(email.trim(), password, captcha);
        if (r.needsCode) askCode('signup', `Te enviamos un código de 6 dígitos a ${email.trim()}. Escríbelo aquí para activar tu cuenta.`);
      } else if (mode === 'reset') {
        await backend.resetPassword(email.trim(), captcha);
        askCode('recovery', 'Si el correo tiene una cuenta, te llegará un código de 6 dígitos. Escríbelo aquí para crear una nueva contraseña.');
      } else {
        if (codeFor === 'recovery') setRecovery(true);
        await backend.verifyCode(email.trim(), code, codeFor);
      }
    } catch (er) {
      if (mode === 'code' && codeFor === 'recovery') setRecovery(false);
      setMsg({ ok: false, text: /token|otp|expired|invalid/i.test(er.message) ? 'El código no es válido o ya venció. Revisa el último correo o pide uno nuevo.' : friendlyError(er.message) });
    }
    // Cada token sirve una sola vez: pedir uno nuevo
    if (CAPTCHA_KEY) { setCaptcha(null); setCaptchaRound(n => n + 1); }
    setBusy(false);
  };

  const resend = async () => {
    setMsg(null);
    try { await backend.resendCode(email.trim(), codeFor, captcha); setMsg({ ok: true, text: 'Te enviamos un código nuevo. Puede tardar un minuto; revisa también spam.' }); }
    catch (er) { setMsg({ ok: false, text: friendlyError(er.message) }); }
  };

  const go = m => { setMode(m); setMsg(null); };

  return (
    <main className="login">
      <div className="login-card">
        <h1 className="login-logo"><BrandLockup width={250} /></h1>
        <p className="tagline">{TAGLINE}</p>
        <form onSubmit={submit} className="form-grid">
          {mode !== 'code' && (
            <label className="span2">Correo
              <input id="lg-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
            </label>
          )}
          {(mode === 'in' || mode === 'up') && (
            <label className="span2">Contraseña
              <input id="lg-pass" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
                minLength={mode === 'up' ? 8 : 6} maxLength={72} required value={password} onChange={e => setPassword(e.target.value)} />
              {mode === 'up' && <span className="muted small">Mínimo 8 caracteres, con letras y números.</span>}
            </label>
          )}
          {mode === 'code' && (
            <label className="span2">Código de 6 dígitos
              <input id="lg-code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required
                className="code-input" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            </label>
          )}
          {mode === 'up' && (
            <label className="span2 check">
              <input id="lg-accept" type="checkbox" checked={accept} onChange={e => setAccept(e.target.checked)} />
              <span>
                Acepto los {LEGAL.terms ? <a className="link" href={LEGAL.terms} target="_blank" rel="noreferrer">términos de uso</a> : 'términos de uso'} y
                la {LEGAL.privacy ? <a className="link" href={LEGAL.privacy} target="_blank" rel="noreferrer">política de privacidad</a> : 'política de privacidad'}.
                Tengo 14 años o más, o cuento con autorización de mi madre, padre o tutor.
              </span>
            </label>
          )}
          {mode !== 'code' && <Captcha onToken={onToken} resetKey={mode + captchaRound} />}
          {msg && <p className={'span2 small ' + (msg.ok ? 'pos' : 'error')} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
          <button className="btn span2" disabled={busy}>
            {mode === 'in' ? 'Entrar' : mode === 'up' ? 'Crear cuenta' : mode === 'reset' ? 'Enviar código' : 'Confirmar código'}
          </button>
        </form>
        <div className="row gap wrap center">
          {mode === 'code' && <button className="link" onClick={resend}>Enviar otro código</button>}
          {mode !== 'in' && <button className="link" onClick={() => go('in')}>Ya tengo cuenta</button>}
          {mode !== 'up' && mode !== 'code' && <button className="link" onClick={() => go('up')}>Crear cuenta</button>}
          {mode !== 'reset' && mode !== 'code' && <button className="link" onClick={() => go('reset')}>Olvidé mi contraseña</button>}
        </div>
        <button className="btn ghost guest-btn" onClick={() => setGuest(true)}>Explorar sin cuenta</button>
        <p className="muted small center">Mira todas las colecciones y precios. Para guardar tu colección necesitas una cuenta gratis.</p>
        <LegalLinks />
      </div>
    </main>
  );
}

// Nueva contraseña (después de confirmar el código de recuperación)
export function NewPassword() {
  const { backend, setRecovery, notify } = useStore();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    if (pw.length < 8) return setMsg('Usa al menos 8 caracteres.');
    if (pw !== pw2) return setMsg('Las contraseñas no coinciden.');
    setBusy(true);
    try { await backend.updatePassword(pw); setRecovery(false); notify('Contraseña actualizada'); }
    catch (er) { setMsg(friendlyError(er.message)); }
    setBusy(false);
  };
  return (
    <main className="login">
      <div className="login-card">
        <h1 className="brand">Nueva contraseña</h1>
        <form onSubmit={submit} className="form-grid">
          <label className="span2">Nueva contraseña
            <input id="np-1" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={pw} onChange={e => setPw(e.target.value)} />
          </label>
          <label className="span2">Repítela
            <input id="np-2" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={pw2} onChange={e => setPw2(e.target.value)} />
          </label>
          {msg && <p className="span2 small error" role="alert">{msg}</p>}
          <button className="btn span2" disabled={busy}>Guardar contraseña</button>
        </form>
      </div>
    </main>
  );
}
