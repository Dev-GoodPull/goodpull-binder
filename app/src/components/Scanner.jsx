import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { cardNumber, clp } from '../lib/format.js';
import { getOcr, nameScore, parseNumber, prepare, readName, readNumberSmart } from '../lib/ocr.js';
import { CardFace } from './CardFace.jsx';
import { cardName, cardVariants, groupCards, setTitle } from '../lib/catalog.js';
import { friendlyError } from '../lib/legal.js';

// Escáner (Pro; el plan gratis tiene escaneos de prueba): pones la carta en el marco, la app lee su NOMBRE y su NÚMERO
// (ej. Pikachu · 025/131) y la agregas con un toque. Si hay varias posibles, eliges la tuya por la foto.
export default function Scanner() {
  const { scanner, setScanner, backend, priceOf, adjust, activePurchase, notify, allow, consumeScan, isPro, scanStatus, items } = useStore();
  const groupId = scanner?.groupId || null;
  const videoRef = useRef(null);
  const boxRef = useRef(null);
  const nameRef = useRef(null);
  const tickRef = useRef(0);
  const nameSeenRef = useRef({ name: null, count: 0, noNumber: 0 });
  const streamRef = useRef(null);
  const busyRef = useRef(false);
  const lastRef = useRef(null);
  const ignoreRef = useRef({ raw: null, until: 0 }); // no repetir la misma carta justo después de agregarla
  const [camera, setCamera] = useState('starting'); // starting | on | off
  const [camError, setCamError] = useState('');
  const [ocrReady, setOcrReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [seen, setSeen] = useState('');
  const [result, setResult] = useState(null); // { number, matches, scope }
  const [pick, setPick] = useState(null);     // carta elegida: { base, members }
  const [choice, setChoice] = useState(null); // versión elegida: { product, sub, label }
  const [added, setAdded] = useState([]);
  const [manual, setManual] = useState('');
  const [torch, setTorch] = useState(null); // null = no disponible
  const [scope, setScope] = useState(groupId ? 'set' : 'all');

  const close = useCallback(() => setScanner(null), [setScanner]);

  // Cámara trasera
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara aquí.');
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false,
        });
        if (!alive) { s.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = s;
        const v = videoRef.current; v.srcObject = s; await v.play();
        const track = s.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() || {};
        if (caps.torch) setTorch(false);
        // Enfoque automático continuo (si el teléfono lo permite): el número es muy chico y necesita estar nítido
        if (caps.focusMode?.includes?.('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        setCamera('on');
      } catch (e) {
        if (!alive) return;
        setCamera('off');
        setCamError(/denied|permission|notallowed/i.test(e.name + e.message)
          ? 'No diste permiso para usar la cámara. Puedes activarlo en la configuración del teléfono, tomar una foto o escribir el número.'
          : 'No se pudo abrir la cámara en este dispositivo. Toma una foto o escribe el número.');
      }
    })();
    getOcr().then(() => alive && setOcrReady(true)).catch(() => alive && setOcrReady(false));
    return () => { alive = false; streamRef.current?.getTracks().forEach(t => t.stop()); };
  }, []);

  useEffect(() => {
    const onKey = e => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [close]);

  // Busca por número (y usa el nombre leído para elegir entre cartas con el mismo número) o, si no hay número, por nombre
  const lookup = useCallback(async (parsed, forceScope, name) => {
    const sc = forceScope || scope;
    let matches;
    if (parsed) matches = await backend.findByNumber(parsed.n, parsed.total, sc === 'set' ? groupId : null);
    else {
      matches = (await backend.searchProducts(name)).filter(p => p.kind === 'card' && (sc !== 'set' || p.group_id === groupId));
    }
    // Las versiones de una misma carta (Poké Ball, Master Ball…) se juntan
    let cards = groupCards(matches);
    if (name && cards.length > 1) {
      // Mejor nombre primero; a igual nombre, las colecciones más nuevas (lo más probable al escanear)
      const pub = c => String(c.base.set?.published_on || '');
      const scored = cards.map(c => ({ c, s: nameScore(name, c.base.name) })).sort((a, b) => b.s - a.s || pub(b.c).localeCompare(pub(a.c)));
      if (scored[0].s > 0) {
        const top = scored.filter(x => x.s === scored[0].s).map(x => x.c);
        cards = [...top, ...scored.filter(x => x.s !== scored[0].s).map(x => x.c)];
        if (top.length === 1 && parsed) cards = top; // nombre + número: es esa
      }
    }
    setResult({ number: parsed, name: name || null, matches, cards, scope: sc });
    const only = cards.length === 1 ? cards[0] : null;
    setPick(only);
    setChoice(only ? cardVariants(only.members)[0] : null);
    return matches;
  }, [backend, groupId, scope]);

  // Cada lectura con resultado consume un escaneo (lo cuenta el servidor; el plan gratis tiene escaneos de prueba)
  const found = useCallback(async (parsed, name) => {
    if (!allow('scans')) { setPaused(true); return; }
    setPaused(true);
    navigator.vibrate?.(40);
    const matches = await lookup(parsed, null, name);
    if (matches.length && !(await consumeScan())) { setResult(null); setPick(null); setChoice(null); }
  }, [allow, lookup, consumeScan]);

  // Lee el marco cada medio segundo: el número en cada vuelta y el nombre cada dos.
  // Acepta el número cuando sale igual dos veces seguidas (con el último nombre leído para desempatar);
  // si el número no se lee, acepta el nombre cuando sale igual dos veces.
  useEffect(() => {
    if (camera !== 'on' || !ocrReady || paused) return;
    const cropOf = (v, el) => {
      const vr = v.getBoundingClientRect(), br = el.getBoundingClientRect();
      const scale = Math.max(vr.width / v.videoWidth, vr.height / v.videoHeight);
      const offX = (vr.width - v.videoWidth * scale) / 2, offY = (vr.height - v.videoHeight * scale) / 2;
      return { x: Math.max(0, (br.left - vr.left - offX) / scale), y: Math.max(0, (br.top - vr.top - offY) / scale), w: br.width / scale, h: br.height / scale };
    };
    const t = setInterval(async () => {
      if (busyRef.current) return;
      const v = videoRef.current, box = boxRef.current, nbox = nameRef.current;
      if (!v || !box || !v.videoWidth) return;
      busyRef.current = true;
      try {
        const ns = nameSeenRef.current;
        if (nbox && tickRef.current++ % 2 === 1) {
          const { name } = await readName(prepare(v, cropOf(v, nbox), { binary: tickRef.current % 4 === 3 }));
          if (name) { ns.count = name === ns.name ? ns.count + 1 : 1; ns.name = name; }
          if (ns.name && ns.count >= 2 && ns.noNumber >= 4) { ns.count = 0; ns.noNumber = 0; await found(null, ns.name); }
        } else {
          const { parsed, text } = await readNumberSmart(v, cropOf(v, box), tickRef.current);
          setSeen([ns.name, text.replace(/\s+/g, '')].filter(Boolean).join(' · '));
          const ig = ignoreRef.current;
          if (parsed && parsed.raw === ig.raw && Date.now() < ig.until) { busyRef.current = false; return; }
          if (parsed) {
            ns.noNumber = 0;
            // Se acepta al tiro si ese número existe en el catálogo; si no, hay que leerlo igual dos veces.
            // Un número leído sin "/" (suposición) necesita además el nombre o dos lecturas iguales.
            const hits = await backend.findByNumber(parsed.n, parsed.total, scope === 'set' ? groupId : null);
            const twice = lastRef.current === parsed.raw;
            const ok = parsed.guessed
              ? hits.length > 0 && (twice || (ns.name && hits.some(p => nameScore(ns.name, p.name) > 0)))
              : hits.length > 0 || twice;
            if (ok) { lastRef.current = null; await found(parsed, ns.name); }
            else lastRef.current = parsed.raw;
          } else ns.noNumber++;
        }
      } catch { /* sigue intentando */ }
      busyRef.current = false;
    }, 450);
    return () => clearInterval(t);
  }, [camera, ocrReady, paused, found, backend, scope, groupId]);

  // Foto (sin cámara en vivo): busca el número en franjas de la parte baja de la carta
  const fromPhoto = async file => {
    if (!file) return;
    setSeen('Leyendo la foto…');
    try {
      const url = URL.createObjectURL(file);
      const img = new Image(); img.src = url; await img.decode();
      const W = img.naturalWidth, H = img.naturalHeight;
      const tries = [];
      for (const top of [0.86, 0.9, 0.82, 0.93, 0.78]) {
        for (const [x0, w] of [[0, 0.5], [0.5, 0.5], [0, 1]]) tries.push({ x: W * x0, y: H * top, w: W * w, h: H * 0.08 });
      }
      tries.push(null); // imagen completa (por si la foto ya es solo el número)
      let parsed = null, name = null;
      // Nombre: franja de arriba a la izquierda (ayuda a confirmar el número)
      nameLoop: for (const top of [0.035, 0.05, 0.02]) {
        for (const binary of [false, true]) {
          const r = await readName(prepare(img, { x: W * 0.06, y: H * top, w: W * 0.62, h: H * 0.06 }, { binary })).catch(() => ({}));
          if (r.name) { name = r.name; break nameLoop; }
        }
      }
      const guesses = new Map();
      for (const c of tries) {
        const r = await readNumberSmart(img, c ? { ...c, h: Math.min(c.h, H - c.y) } : null, 0, 5);
        if (!r.parsed) continue;
        if (!r.parsed.guessed) { parsed = r.parsed; break; }
        // Número leído sin "/": vale si existe y coincide con el nombre, o si sale igual en dos franjas
        const hits = await backend.findByNumber(r.parsed.n, r.parsed.total, null);
        if (!hits.length) continue;
        const seenTimes = (guesses.get(r.parsed.raw) || 0) + 1; guesses.set(r.parsed.raw, seenTimes);
        if (seenTimes >= 2 || (name && hits.some(p => nameScore(name, p.name) > 0))) { parsed = r.parsed; break; }
      }
      URL.revokeObjectURL(url);
      if (!parsed && !name) { setSeen(''); setPaused(false); notify('No pude leer la carta en la foto. Sácala de frente, cerca y con buena luz, o escribe el número.'); return; }
      setSeen([name, parsed?.raw].filter(Boolean).join(' · '));
      await found(parsed, name);
    } catch { setSeen(''); setPaused(false); notify('No se pudo leer la foto'); }
  };

  const searchManual = async e => {
    e.preventDefault();
    const parsed = parseNumber(manual) || (/^\d{1,3}$/.test(manual.trim()) ? { n: parseInt(manual, 10), total: null, raw: manual.trim() } : null);
    if (!parsed) {
      if (manual.trim().length >= 3 && /[a-z]/i.test(manual)) { setPaused(true); await lookup(null, null, manual.trim()); return; }
      notify('Escribe el número como sale en la carta (ej. 025/131) o su nombre'); return;
    }
    setPaused(true);
    await lookup(parsed);
  };

  const next = () => {
    if (result?.number) ignoreRef.current = { raw: result.number.raw, until: Date.now() + 3500 };
    nameSeenRef.current = { name: null, count: 0, noNumber: 0 };
    setResult(null); setPick(null); setChoice(null); setSeen(''); lastRef.current = null; setPaused(false); };

  const add = async () => {
    if (!pick) return;
    try {
      await adjust(choice.product, choice.sub, 1, activePurchase ? { purchase_id: activePurchase.id } : {});
      setAdded(l => [{ key: Date.now(), p: choice.product, sub: choice.sub }, ...l]);
      notify(`+1 ${cardName(choice.product)} ${cardNumber(choice.product)} · ${choice.label}`);
      next();
    } catch (er) { notify(friendlyError(er.message)); }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    try { await track.applyConstraints({ advanced: [{ torch: !torch }] }); setTorch(!torch); } catch { setTorch(null); }
  };

  const owned = p => items.filter(i => i.product_id === p.product_id).reduce((a, i) => a + i.quantity, 0);
  const left = isPro || scanStatus.limit == null ? null : Math.max(0, scanStatus.limit - scanStatus.used);

  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Escanear cartas">
      <div className="scan-top">
        <button className="scan-x" onClick={close} aria-label="Cerrar escáner">✕</button>
        <div className="scan-title">
          <strong>Escanear</strong>
          <span>{scope === 'set' && scanner?.setName ? scanner.setName : 'Todas las colecciones'}{activePurchase ? ' · compra activa' : ''}</span>
        </div>
        {torch !== null ? <button className={'scan-x' + (torch ? ' on' : '')} onClick={toggleTorch} aria-label="Linterna" aria-pressed={torch}>ϟ</button> : <span className="scan-x ghost" />}
      </div>

      <div className="scan-stage">
        <video ref={videoRef} playsInline muted aria-hidden="true" hidden={camera !== 'on'} />
        {camera === 'on' && (
          <div className="scan-overlay" aria-hidden="true">
            <div className="scan-card">
              <div className="scan-name-box" ref={nameRef} />
              <span className="scan-laser" />
              <div className="scan-box" ref={boxRef} />
            </div>
          </div>
        )}
        {camera === 'starting' && <p className="scan-msg">Abriendo la cámara…</p>}
        {camera === 'off' && (
          <div className="scan-msg">
            <p>{camError}</p>
            <label className="btn">
              Tomar foto de la carta
              <input id="scan-photo" type="file" accept="image/*" capture="environment" hidden onChange={e => fromPhoto(e.target.files?.[0])} />
            </label>
          </div>
        )}
      </div>

      <div className="scan-panel">
        {!result ? (
          <>
            <p className="scan-hint">
              {camera === 'on'
                ? (ocrReady ? 'Pon la carta dentro del marco, de frente y sin reflejos. Acércala hasta que llene el marco: leemos su nombre y su número.' : 'Preparando el lector…')
                : 'Toma una foto de la carta de frente, o escribe su número o nombre.'}
            </p>
            {seen && <p className="scan-seen mono" aria-live="polite">Leyendo: {seen}</p>}
            {camera === 'on' && (
              // La foto sale con toda la resolución de la cámara (mucho más nítida que el video): lee mejor el número chico
              <label className="btn scan-photo-btn">
                📷 Sacar foto nítida
                <input id="scan-photo-live" type="file" accept="image/*" capture="environment" hidden
                  onChange={e => { setPaused(true); fromPhoto(e.target.files?.[0]).finally(() => { e.target.value = ''; }); }} />
              </label>
            )}
            <form className="scan-manual" onSubmit={searchManual}>
              <input id="scan-manual" placeholder="O escribe: 025/131 o Pikachu" value={manual} onChange={e => setManual(e.target.value)} />
              <button className="btn" type="submit">Buscar</button>
            </form>
            {left != null && <p className="scan-left">Prueba gratis: te quedan {left} de {scanStatus.limit} escaneos. El escáner es parte de Pro.</p>}
          </>
        ) : (
          <div className="scan-result">
            <p className="scan-num mono">{result.number ? result.number.raw : result.name}</p>
            {result.number && result.name && <p className="muted small">Nombre leído: {result.name}</p>}
            {result.matches.length === 0 && (
              <>
                <p>No encontramos esa carta{result.scope === 'set' ? ' en este set' : ''}.</p>
                <div className="row gap wrap">
                  {result.scope === 'set' && <button className="btn" onClick={() => { setScope('all'); lookup(result.number, 'all', result.name); }}>Buscar en todas</button>}
                  <button className="btn ghost" onClick={next}>Volver a escanear</button>
                </div>
              </>
            )}
            {result.cards.length > 1 && !pick && (
              <>
                <p className="muted small">{result.number ? `Hay ${result.cards.length} cartas con ese número.` : `Encontramos ${result.cards.length} cartas con ese nombre.`} Elige la tuya por la foto:</p>
                <ul className="scan-choices photo-grid">
                  {result.cards.slice(0, 24).map(c => (
                    <li key={c.key}>
                      <button className="photo-pick" onClick={() => { setPick(c); setChoice(cardVariants(c.members)[0]); }} aria-label={`${cardName(c.base)} · ${setTitle(c.base.set)} ${cardNumber(c.base)}`}>
                        <CardFace product={c.base} size="sm" />
                        <span className="small"><strong>{cardName(c.base)}</strong><span className="muted">{setTitle(c.base.set)} · {cardNumber(c.base)}</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
                <button className="btn ghost" onClick={next}>Volver a escanear</button>
              </>
            )}
            {pick && (
              <div className="scan-pick">
                <CardFace product={choice?.product || pick.base} size="md" subType={choice?.sub} />
                <div className="scan-pick-info">
                  <strong>{cardName(pick.base)}</strong>
                  <span className="muted small">{setTitle(pick.base.set)} · {cardNumber(pick.base)}</span>
                  <span className="muted small">{pick.base.rarity}{pick.members.reduce((a, m) => a + owned(m), 0) ? ` · ya tienes ${pick.members.reduce((a, m) => a + owned(m), 0)}` : ''}</span>
                  <div className="scan-subs" role="radiogroup" aria-label="Versión">
                    {cardVariants(pick.members).map(v => {
                      const on = choice && choice.product.product_id === v.product.product_id && choice.sub === v.sub;
                      const pr = priceOf(v.product, v.sub).clp;
                      return (
                        <button key={v.product.product_id + '|' + v.sub} role="radio" aria-checked={on} className={'chip' + (on ? ' on' : '')} onClick={() => setChoice(v)}>
                          {v.short} <span className="mono">{pr != null ? clp(pr) : ''}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="row gap">
                    <button className="btn" onClick={add}>Agregar</button>
                    <button className="btn ghost" onClick={next}>Saltar</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        {added.length > 0 && (
          <div className="scan-added">
            <span className="muted small">Agregadas ahora: {added.length}</span>
            <div className="scan-strip">
              {added.slice(0, 12).map(a => <CardFace key={a.key} product={a.p} size="xs" subType={a.sub} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
