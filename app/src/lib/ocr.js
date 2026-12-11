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
      worker._psmSparse = PSM.SPARSE_TEXT;
      return worker;
    })().catch(e => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

// Prepara el recorte: escala, pasa a gris y aumenta el contraste para que el número se lea mejor.
// opts.width: ancho objetivo (más ancho = letras chicas más legibles) · opts.binary: blanco y negro puro (umbral de Otsu)
export function prepare(source, crop, opts = {}) {
  const sw = crop?.w ?? (source.videoWidth || source.naturalWidth || source.width);
  const sh = crop?.h ?? (source.videoHeight || source.naturalHeight || source.height);
  const scale = Math.max(1, Math.min(5, (opts.width || 900) / sw));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, crop?.x ?? 0, crop?.y ?? 0, sw, sh, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  let sum = 0;
  const hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = y; sum += y; hist[y | 0]++; }
  const n = d.length / 4, mean = sum / n;
  // Si el fondo es oscuro (texto claro), invierte para que el texto quede oscuro sobre claro
  const invert = opts.invert ?? mean < 110;
  let cut = 128;
  if (opts.binary) { // umbral de Otsu: separa letras y fondo aunque la luz no sea pareja
    let sB = 0, wB = 0, best = 0; const sAll = hist.reduce((a, h, i) => a + h * i, 0);
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break;
      sB += t * hist[t]; const mB = sB / wB, mF = (sAll - sB) / wF, v = wB * wF * (mB - mF) ** 2;
      if (v > best) { best = v; cut = t; }
    }
  }
  for (let i = 0; i < d.length; i += 4) {
    let y = d[i];
    y = opts.binary ? (y > cut ? 255 : 0) : (y - mean) * 1.8 + 128;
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
  if (m) {
    const n = parseInt(m[1], 10), total = parseInt(m[2], 10);
    // Se muestra con los ceros de la carta ("04/128" leído → 004/128)
    if (n && total && n <= 400 && total <= 400) return { n, total, raw: `${String(n).padStart(m[2].length, '0')}/${m[2]}` };
  }
  // Con poca luz o la carta movida, la "/" (muy delgada) a veces no se lee: "098088" → 098/088.
  // Es una suposición: el escáner solo la acepta si ese número existe en el catálogo.
  const g = clean.match(/(?<!\d)(\d{3})(\d{3})(?!\d)/);
  if (g) {
    const n = parseInt(g[1], 10), total = parseInt(g[2], 10);
    if (n && total >= 10 && n <= 400 && total <= 400) return { n, total, raw: `${g[1]}/${g[2]}`, guessed: true };
  }
  return null;
}

let mode = null;
async function setMode(w, m, sparse = false) {
  const key = m + (sparse ? ':sparse' : '');
  if (mode === key) return;
  await w.setParameters({
    tessedit_char_whitelist: m === 'number' ? '0123456789/' : "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzéÉ'.- ",
    tessedit_pageseg_mode: sparse ? w._psmSparse : w._psm,
  });
  mode = key;
}

export async function readNumber(canvas, sparse = false) {
  const w = await getOcr();
  await setMode(w, 'number', sparse);
  const { data } = await w.recognize(canvas);
  return { parsed: parseNumber(data.text), text: data.text.trim(), confidence: data.confidence };
}

// La franja de abajo trae más cosas que el número (código del set, ilustrador, rareza), y la luz cambia.
// Prueba varias lecturas y se queda con la primera que parezca un número de carta (ej. 098/088).
// attempt: cuál probar en esta vuelta (el escáner va rotando para no tardar demasiado en cada una).
export async function readNumberSmart(source, crop, attempt = 0, count = 2) {
  const tries = [
    { c: crop, opts: { width: 1400 }, sparse: true },                                        // franja completa
    { c: crop && { ...crop, w: crop.w * 0.6 }, opts: { width: 1200, binary: true }, sparse: false }, // mitad izquierda (cartas nuevas)
    { c: crop, opts: { width: 1400, binary: true }, sparse: true },                           // franja completa en blanco y negro
    { c: crop && { ...crop, x: crop.x + crop.w * 0.4, w: crop.w * 0.6 }, opts: { width: 1200, binary: true }, sparse: false }, // mitad derecha (cartas antiguas)
    { c: crop && { ...crop, w: crop.w * 0.6 }, opts: { width: 2000 }, sparse: true },          // mitad izquierda más grande (letra muy chica)
  ];
  const order = Array.from({ length: Math.min(count, tries.length) }, (_, k) => (attempt + k) % tries.length);
  let last = { parsed: null, text: '' };
  for (const i of order) {
    const t = tries[i];
    last = await readNumber(prepare(source, t.c, t.opts), t.sparse);
    if (last.parsed) return last;
  }
  return last;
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
