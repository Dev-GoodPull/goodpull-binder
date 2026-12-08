// Lector del nombre y el número de la carta (ej. "Pikachu" y "025/131") con Tesseract, 100 % en el dispositivo.
// Se carga solo cuando abres el escáner. Un solo lector que cambia de modo (números / letras).

let workerPromise = null;

export function getOcr() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, PSM } = await import('tesseract.js');
      const base = new URL('./ocr/', document.baseURI).href;
      const worker = await createWorker('eng', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base,
        // VITE_OCR_LANG_FILE permite servir el archivo de idioma con otro nombre (lo usa la demo publicada)
        langPath: import.meta.env.VITE_OCR_LANG_FILE ? `${base}${import.meta.env.VITE_OCR_LANG_FILE}?f=` : base,
        gzip: true,
        workerBlobURL: false,
      });
      worker._psm = PSM.SINGLE_LINE;
      return worker;
    })().catch(e => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

// Prepara el recorte: escala, pasa a gris y aumenta el contraste para que el número se lea mejor
export function prepare(source, crop) {
  const sw = crop?.w ?? (source.videoWidth || source.naturalWidth || source.width);
  const sh = crop?.h ?? (source.videoHeight || source.naturalHeight || source.height);
  const scale = Math.max(1, Math.min(4, 900 / sw));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, crop?.x ?? 0, crop?.y ?? 0, sw, sh, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = y; sum += y; }
  const mean = sum / (d.length / 4);
  // Si el fondo es oscuro (texto claro), invierte para que el texto quede oscuro sobre claro
  const invert = mean < 110;
  for (let i = 0; i < d.length; i += 4) {
    let y = d[i];
    y = (y - mean) * 1.8 + 128;
    if (invert) y = 255 - y;
    y = Math.max(0, Math.min(255, y));
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Busca el patrón número/total en el texto leído
export function parseNumber(text) {
  const clean = String(text || '').replace(/\s+/g, '').replace(/[|\\lI]/g, '/');
  const m = clean.match(/(\d{1,3})\/(\d{2,3})/);
  if (!m) return null;
  const n = parseInt(m[1], 10), total = parseInt(m[2], 10);
  if (!n || !total || n > 400 || total > 400) return null;
  return { n, total, raw: `${m[1]}/${m[2]}` };
}

let mode = null;
async function setMode(w, m) {
  if (mode === m) return;
  await w.setParameters({
    tessedit_char_whitelist: m === 'number' ? '0123456789/' : "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzéÉ'.- ",
    tessedit_pageseg_mode: w._psm,
  });
  mode = m;
}

export async function readNumber(canvas) {
  const w = await getOcr();
  await setMode(w, 'number');
  const { data } = await w.recognize(canvas);
  return { parsed: parseNumber(data.text), text: data.text.trim(), confidence: data.confidence };
}

// Nombre de la carta (arriba a la izquierda). Devuelve la palabra más larga y confiable, o null.
export function parseName(text) {
  const words = String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Za-z'.-]+/)
    .map(w => w.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '')).filter(w => w.length >= 3 && !/^(hp|basic|stage|ex|gx|vmax|vstar|evolves|from)$/i.test(w));
  if (!words.length) return null;
  return words.slice(0, 3).join(' ');
}
export async function readName(canvas) {
  const w = await getOcr();
  await setMode(w, 'name');
  const { data } = await w.recognize(canvas);
  return { name: data.confidence >= 45 ? parseName(data.text) : null, text: data.text.trim(), confidence: data.confidence };
}

// ¿Se parece el nombre leído al de la carta? (tolera 1-2 letras mal leídas)
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '');
function lev(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return d[b.length];
}
export function nameScore(read, cardName) {
  const r = norm(read).split(' ').filter(Boolean), c = norm(cardName).split(' ').filter(Boolean);
  if (!r.length || !c.length) return 0;
  let score = 0;
  for (const w of r) {
    const best = Math.min(...c.map(x => lev(w, x.slice(0, Math.max(w.length, 3)))));
    if (best === 0) score += 3; else if (best <= Math.max(1, Math.floor(w.length / 4))) score += 2;
  }
  return score;
}
