import { useEffect, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { COMPARISON, PRICES, REASONS } from '../lib/plans.js';
import { buy, isNative, loadPackages, paymentsAvailable, restore } from '../lib/payments.js';
import { clp } from '../lib/format.js';
import { LogoMark, Sheet } from './ui.jsx';
import { PRO_NAME } from '../lib/brand.js';
import { LegalLinks } from '../pages/Login.jsx';

const Mark = ({ v }) => (v === true ? <span className="yes" aria-label="Incluido">✓</span>
  : v === false ? <span className="no" aria-label="No incluido">—</span> : <span className="mono small">{v}</span>);

// Pantalla Pro. Pro se compra SOLO dentro de la app (Apple / Google). Apple exige mostrar precio, periodo,
// prueba gratis y renovación automática antes de pagar, más "Restaurar compras" y los links legales.
export default function Paywall() {
  const { paywall, setPaywall, backend, user, refreshPlan, setPlan, notify, isPro } = useStore();
  const [period, setPeriod] = useState('yearly');
  const [pkgs, setPkgs] = useState([]);
  const [busy, setBusy] = useState(false);
  const open = paywall != null;

  useEffect(() => {
    if (!open || backend.demo || !isNative() || !user) return;
    loadPackages(user.id).then(setPkgs).catch(() => setPkgs([]));
  }, [open, backend, user]);

  if (!open) return null;
  const close = () => setPaywall(null);
  const pkgOf = k => pkgs.find(p => (k === 'yearly' ? p.packageType === 'ANNUAL' : p.packageType === 'MONTHLY'));
  const price = k => pkgOf(k)?.product?.priceString || clp(PRICES[k]);
  const saving = Math.round((1 - PRICES.yearly / (PRICES.monthly * 12)) * 100);
  const trialDays = PRICES.trialDays || 0;

  const subscribe = async () => {
    setBusy(true);
    try {
      if (backend.demo) {
        await backend.setDemoPlan('pro'); setPlan('pro'); notify('Pro activado (demo)'); close();
      } else {
        await buy({ userId: user.id, pkg: pkgOf(period) });
        // El aviso de pago puede tardar unos segundos en llegar al servidor
        for (let i = 0; i < 8; i++) {
          const p = await refreshPlan().catch(() => 'free');
          if (p === 'pro') { notify('¡Bienvenido a Pro!'); close(); break; }
          await new Promise(r => setTimeout(r, 2500));
        }
      }
    } catch (e) {
      if (!/cancel/i.test(e.message || '')) notify(/configurad|celular/.test(e.message || '') ? e.message : 'No se pudo completar el pago. No se hizo ningún cobro.');
    }
    setBusy(false);
  };

  const terms = period === 'yearly' && trialDays
    ? `Prueba gratis de ${trialDays} días; luego ${price('yearly')} al año.`
    : `${price(period)} ${period === 'yearly' ? 'al año' : 'al mes'}.`;

  return (
    <Sheet open onClose={close} title={PRO_NAME}>
      <div className="pw-hero">
        <LogoMark size={72} />
        <p className="eyebrow">{REASONS[paywall] || REASONS.default}</p>
        <h3 className="pw-title">{isPro ? <>Ya eres <span className="pull">Pro</span></> : <>Hazte <span className="pull">Pro!</span></>}</h3>
        <p className="muted">Todo ilimitado, modo Master, ganancias, importar CSV, alertas de precio e historial de tus cartas.</p>
      </div>

      <div className="pw-table" role="table" aria-label="Comparación de planes">
        <div className="pw-row pw-head" role="row"><span role="columnheader" /><span role="columnheader">Gratis</span><span role="columnheader">Pro</span></div>
        {COMPARISON.map(([label, f, p]) => (
          <div className="pw-row" role="row" key={label}>
            <span role="cell">{label}</span><span role="cell"><Mark v={f} /></span><span role="cell" className="pw-pro"><Mark v={p} /></span>
          </div>
        ))}
      </div>

      {!isPro && (
        <>
          <div className="pw-plans" role="radiogroup" aria-label="Periodo">
            {[['yearly', 'Anual', `Ahorra ${saving}%`], ['monthly', 'Mensual', '']].map(([k, l, tag]) => (
              <button key={k} role="radio" aria-checked={period === k} className={'pw-plan' + (period === k ? ' on' : '')} onClick={() => setPeriod(k)}>
                <span className="pw-plan-name">{l}{tag && <em>{tag}</em>}</span>
                <span className="pw-plan-price mono">{price(k)}<small>{k === 'yearly' ? '/año' : '/mes'}</small></span>
                {k === 'yearly' && <span className="muted small">{trialDays ? `${trialDays} días gratis · ` : ''}{clp(PRICES.yearly / 12)} al mes</span>}
              </button>
            ))}
          </div>

          <button className="btn pw-cta" disabled={busy || (!backend.demo && !paymentsAvailable())} onClick={subscribe}>
            {busy ? 'Procesando…' : backend.demo ? 'Activar Pro (demo)' : !isNative() ? 'Disponible en la app' : !paymentsAvailable() ? 'Pagos disponibles pronto'
              : period === 'yearly' && trialDays ? `Probar ${trialDays} días gratis` : 'Hazte Pro'}
          </button>
          {!backend.demo && isNative() && (
            <button className="link small center-self" onClick={async () => { await restore(user.id).catch(() => {}); const p = await refreshPlan(); notify(p === 'pro' ? 'Compra restaurada' : 'No encontramos compras anteriores'); }}>
              Restaurar compras
            </button>
          )}
          <p className="muted small pw-legal">
            {backend.demo
              ? 'En la demo no se cobra nada: Pro se activa en este dispositivo y puedes volver al plan gratis desde Cuenta.'
              : `${terms} El cobro se hace a tu cuenta de App Store o Google Play al confirmar${period === 'yearly' && trialDays ? ' (al terminar la prueba)' : ''}. La suscripción se renueva automáticamente al mismo precio, salvo que la canceles al menos 24 horas antes del fin del periodo en la configuración de suscripciones de tu tienda.`}
          </p>
          <LegalLinks />
        </>
      )}
    </Sheet>
  );
}
