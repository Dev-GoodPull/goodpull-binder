import { useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { matchCsv } from '../lib/csvImport.js';
import { cardName, setTitle } from '../lib/catalog.js';
import { Sheet } from './ui.jsx';
import { friendlyError } from '../lib/legal.js';

// Importar colección desde CSV. Gratis: vista previa de lo reconocido. Guardar: Pro.
export default function CsvImport({ onClose }) {
  const { sets, backend, isPro, openPaywall, importItems, notify, defaultLang } = useStore();
  const [state, setState] = useState(null); // { matched, unmatched, total }
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const onFile = async e => {
    const f = e.target.files?.[0]; if (!f) return;
    setErr(''); setState(null);
    if (f.size > 5 * 1024 * 1024) { setErr('El archivo es muy grande (máximo 5 MB).'); return; }
    try {
      const text = await f.text();
      const r = await matchCsv(text, { sets, backend, onProgress: (i, n) => setProgress({ i, n }) });
      setState(r);
    } catch (er) { setErr(er.message || 'No se pudo leer el archivo.'); }
    setProgress(null);
  };

  const save = async () => {
    if (!isPro) { openPaywall('csvImport'); return; }
    setBusy(true);
    try {
      const rows = state.matched.map(({ product, ...r }) => ({ ...r, language: r.language || defaultLang }));
      const n = await importItems(rows);
      notify(`Importamos ${n} registros a tu colección`);
      onClose();
    } catch (er) { notify(friendlyError(er.message)); }
    setBusy(false);
  };

  const units = state?.matched.reduce((a, r) => a + r.quantity, 0) || 0;
  return (
    <Sheet open onClose={onClose} title="Importar colección (CSV)">
      <p className="muted small">Sube el archivo que exportas desde Collectr, TCGplayer, Excel u otra app. Reconocemos las columnas de nombre, set, número, cantidad, impresión, estado e idioma.</p>
      <label className="btn ghost file-btn">Elegir archivo CSV
        <input id="csv-file" type="file" accept=".csv,text/csv,text/plain" onChange={onFile} hidden />
      </label>
      {progress && <p className="mono small" role="status">Buscando cartas… {progress.i} de {progress.n}</p>}
      {err && <p className="error small" role="alert">{err}</p>}
      {state && (
        <div className="import-summary">
          <p className="big-num"><strong>{state.matched.length}</strong> de {state.total} filas reconocidas</p>
          <p className="muted small">{units} cartas en total.{state.unmatched.length ? ` ${state.unmatched.length} no las encontramos: puedes agregarlas a mano después.` : ''}</p>
          {state.matched.length > 0 && (
            <ul className="mini-list">
              {state.matched.slice(0, 8).map((r, i) => <li key={i}><span>{r.quantity}× {cardName(r.product)} <span className="muted small">{setTitle(r.product.set)} {r.product.number || ''}</span></span></li>)}
              {state.matched.length > 8 && <li className="muted small">y {state.matched.length - 8} más…</li>}
            </ul>
          )}
          {state.unmatched.length > 0 && (
            <details><summary className="small">Ver las que no encontramos</summary>
              <ul className="mini-list">{state.unmatched.slice(0, 30).map((u, i) => <li key={i} className="small">{u}</li>)}</ul>
            </details>
          )}
          {state.matched.length > 0 && (
            <button className="btn pw-cta" disabled={busy} onClick={save}>
              {isPro ? `Guardar ${state.matched.length} en mi colección` : 'Guardar con Pro'}
            </button>
          )}
          {!isPro && <p className="muted small center">La vista previa es gratis. Guardar la importación es parte de Pro.</p>}
        </div>
      )}
    </Sheet>
  );
}
