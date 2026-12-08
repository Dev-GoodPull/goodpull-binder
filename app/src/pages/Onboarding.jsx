import { useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { savePref } from '../lib/format.js';
import { BrandLockup, Switch } from '../components/ui.jsx';
import { askPushPermission } from '../lib/push.js';
import { isNative } from '../lib/payments.js';

const LANGS = [
  ['EN', 'Inglés', 'La mayoría de las cartas que se venden en Chile.'],
  ['ES', 'Español', 'Ediciones latinoamericanas y de España. Verás los nombres en español.'],
  ['JP', 'Japonés', 'Sets japoneses (catálogo aparte).'],
  ['PT', 'Portugués', 'Ediciones de Brasil.'],
];
const SOURCES = [
  ['cl', 'Precio Chile (TCGMatch)', 'Lo que se paga en Chile, según el idioma de tu carta. Si no hay precio Chile, usamos TCGplayer.'],
  ['usd', 'TCGplayer (EE.UU.)', 'Precio de mercado de EE.UU. convertido con el dólar del día.'],
];
const STEPS = 3;

// Bienvenida: se muestra una sola vez, al instalar. Deja listas las decisiones que más importan
// y pide el permiso de notificaciones explicando para qué (las novedades de drops quedan apagadas hasta que el usuario las active).
export default function Onboarding({ onDone }) {
  const { defaultLang, setDefaultLang, priceSource, setPriceSource, notifyPrefs, setNotifyPrefs } = useStore();
  const [step, setStep] = useState(0);
  const [lang, setLang] = useState(defaultLang);
  const [src, setSrc] = useState(priceSource);
  const [alerts, setAlerts] = useState(notifyPrefs.notify_price);
  const [drops, setDrops] = useState(false);

  const finish = async () => {
    setDefaultLang(lang);
    setPriceSource(src);
    await setNotifyPrefs({ notify_price: alerts, notify_drops: drops });
    // Solo se pide el permiso del sistema si eligió recibir algo
    if (alerts || drops) await askPushPermission();
    savePref('gp-onboarded', '1');
    onDone();
  };

  const Option = ({ value, current, set, title, text }) => (
    <button className="onb-opt" role="radio" aria-checked={current === value} onClick={() => set(value)}>
      <strong>{title}</strong><span>{text}</span>
    </button>
  );

  return (
    <main className="onb">
      <div className="onb-card">
        <div className="onb-steps" aria-label={`Paso ${step + 1} de ${STEPS}`}>
          {Array.from({ length: STEPS }, (_, i) => <span key={i} className={i <= step ? 'on' : ''} />)}
        </div>

        {step === 0 && (
          <>
            <BrandLockup width={200} />
            <ul className="onb-how" aria-label="Así funciona">
              <li><span className="onb-ico o" aria-hidden="true">+</span><span><strong>Toca el +</strong> en cada carta que te salga: se pinta a color y las holo brillan.</span></li>
              <li><span className="onb-ico g" aria-hidden="true">?</span><span><strong>En blanco y negro</strong> ves las que te faltan y cuánto cuesta completar el set.</span></li>
              <li><span className="onb-ico" aria-hidden="true">$</span><span><strong>Registra compras y ventas</strong> y mira cuánto vale tu colección hoy.</span></li>
            </ul>
            <h1>¿En qué idioma coleccionas?</h1>
            <p className="muted">Las cartas nuevas se guardan en este idioma y los precios se calculan con él (en Chile, una carta en español puede valer menos de la mitad que en inglés). Puedes cambiarlo en cada carta.</p>
            <div className="onb-options" role="radiogroup" aria-label="Idioma principal">
              {LANGS.map(([v, t, d]) => <Option key={v} value={v} current={lang} set={setLang} title={t} text={d} />)}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h1>¿Con qué precio valorizamos?</h1>
            <p className="muted">Puedes cambiarlo cuando quieras en Cuenta.</p>
            <div className="onb-options" role="radiogroup" aria-label="Fuente de precios">
              {SOURCES.map(([v, t, d]) => <Option key={v} value={v} current={src} set={setSrc} title={t} text={d} />)}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h1>Notificaciones</h1>
            <p className="muted">Elige qué avisos quieres recibir. Puedes cambiarlo cuando quieras en Cuenta.</p>
            <div className="onb-options">
              <Switch id="onb-alerts" checked={alerts} onChange={setAlerts} title="Alertas de precio">
                Te avisamos cuando una carta de tus deseos llega al precio que quieres pagar (Pro).
              </Switch>
              <Switch id="onb-drops" checked={drops} onChange={setDrops} title="Novedades de drops GoodPull">
                Avisos de nuevos drops de GoodPull. Es publicidad de nuestra marca: solo te llegan si lo activas. Máximo 3 por semana.
              </Switch>
            </div>
            {isNative() && (alerts || drops) && <p className="muted small">Al terminar, tu teléfono te pedirá permiso para mostrar notificaciones.</p>}
          </>
        )}

        <div className="onb-actions">
          {step > 0 ? <button className="btn ghost" onClick={() => setStep(step - 1)}>Atrás</button> : <span />}
          {step < STEPS - 1 ? <button className="btn" onClick={() => setStep(step + 1)}>Siguiente</button> : <button className="btn" onClick={finish}>Empezar</button>}
        </div>
      </div>
    </main>
  );
}
