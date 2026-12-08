import { useCallback, useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { loadPref } from './lib/format.js';
import Onboarding from './pages/Onboarding.jsx';
import { StoreProvider, useStore } from './lib/store.jsx';
import { LogoMark, Sheet, TabBar } from './components/ui.jsx';
import Home from './pages/Home.jsx';
import Sets from './pages/Sets.jsx';
import SetDetail from './pages/SetDetail.jsx';
import Purchases from './pages/Purchases.jsx';
import MyCollection from './pages/MyCollection.jsx';
import OpenPacks from './pages/OpenPacks.jsx';
import Account from './pages/Account.jsx';
import News from './pages/News.jsx';
import Login, { NewPassword } from './pages/Login.jsx';
import Paywall from './components/Paywall.jsx';
import Scanner from './components/Scanner.jsx';
import Splash from './components/Splash.jsx';
import { onPushOpened } from './lib/push.js';
import { markFirstOpen } from './lib/review.js';

// La animación del logo aparece al abrir la app (en pruebas automáticas se salta, salvo que se pida)
const wantsSplash = () => !navigator.webdriver || loadPref('gp-force-splash', '') === '1';

// Pide crear cuenta cuando alguien que explora sin cuenta intenta guardar algo
function AccountPrompt() {
  const { accountPrompt, setAccountPrompt, setGuest } = useStore();
  if (!accountPrompt) return null;
  return (
    <Sheet open onClose={() => setAccountPrompt(null)} title="Crea tu cuenta">
      <div className="pw-hero">
        <LogoMark size={64} />
        <p>{accountPrompt}</p>
        <p className="muted small">Es gratis. Tu colección queda guardada en tu cuenta y no se pierde si cambias de celular.</p>
      </div>
      <button className="btn pw-cta" onClick={() => { setAccountPrompt(null); setGuest(false); }}>Crear cuenta o entrar</button>
      <button className="link small center-self" onClick={() => setAccountPrompt(null)}>Seguir explorando</button>
    </Sheet>
  );
}

function Shell() {
  const { user, guest, error, toast, reload, scanner, recovery, pending } = useStore();
  const [onboarded, setOnboarded] = useState(() => loadPref('gp-onboarded', '') === '1');
  const [splash, setSplash] = useState(wantsSplash);
  const endSplash = useCallback(() => setSplash(false), []);
  const nav = useNavigate();
  useEffect(() => { markFirstOpen(); }, []);

  // Al tocar una notificación se abre Novedades
  useEffect(() => {
    let off = () => {};
    onPushOpened((data, foreground) => { if (!foreground) nav('/novedades'); else reload(); }).then(f => { off = f; });
    return () => off();
  }, [nav, reload]);

  // La bienvenida va primero (al instalar): idioma, precios y permiso de notificaciones
  if (splash) return <Splash onDone={endSplash} />;
  if (!onboarded) return <Onboarding onDone={() => setOnboarded(true)} />;
  if (user === undefined) return <div className="boot" aria-busy="true"><LogoMark size={88} title="Cargando" /></div>;
  if (recovery) return <NewPassword />;
  if (!user && !guest) return <Login />;
  return (
    <>
      {error && (
        <div className="banner error-banner" role="alert">
          <p>No se pudieron cargar los datos: {error}</p>
          <button className="btn small ghost" onClick={reload}>Reintentar</button>
        </div>
      )}
      {pending > 0 && (
        <div className="banner offline-banner" role="status">
          <p>Sin señal: {pending === 1 ? '1 cambio se guardará' : `${pending} cambios se guardarán`} cuando vuelva la conexión.</p>
        </div>
      )}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/sets" element={<Sets />} />
        <Route path="/set/:gid" element={<SetDetail />} />
        <Route path="/compras" element={<Purchases />} />
        <Route path="/mi" element={<MyCollection />} />
        <Route path="/abrir/:itemId" element={<OpenPacks />} />
        <Route path="/deseos" element={<Navigate to="/mi?tab=deseos" replace />} />
        <Route path="/cuenta" element={<Account />} />
        <Route path="/novedades" element={<News />} />
        <Route path="*" element={<Home />} />
      </Routes>
      <TabBar />
      <Paywall />
      <AccountPrompt />
      {scanner && <Scanner />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <Shell />
      </HashRouter>
    </StoreProvider>
  );
}
