// Genera el ícono de la app, el ícono adaptable de Android, las pantallas de inicio y los favicons
// desde los archivos originales de la marca (resources/brand/).
// Uso: node scripts/make-icons.mjs
// Si cambias el logo, reemplaza los PNG de resources/brand/ (mismo nombre) y vuelve a correrlo.
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const b64 = p => readFileSync(resolve(p)).toString('base64');
const anton = b64('node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2');
const img = p => `data:image/png;base64,${b64(p)}`;
const SOBRE = img('resources/brand/sobre.png');
const LOGO = img('resources/brand/logo-principal.png');
const LOGO_DARK = img('resources/brand/logo-fondo-oscuro.png');

const C = { cream: '#F2ECE1', ink: '#121212', orange: '#FF5A1F', yellow: '#FFD23F' };

const page = (w, h, body, bg) => `<!doctype html><html><head><style>
@font-face{font-family:Anton;src:url(data:font/woff2;base64,${anton}) format('woff2')}
html,body{margin:0;width:${w}px;height:${h}px;background:${bg};overflow:hidden}
.c{width:100%;height:100%;display:flex;align-items:center;justify-content:center}
.lock{position:relative;display:inline-block}
.lock img{display:block;width:100%}
.tag{position:absolute;right:1%;bottom:-11%;font-family:Anton;letter-spacing:.06em;line-height:1;background:${C.yellow};color:${C.ink};
  border:solid ${C.ink};border-radius:.22em;padding:.16em .36em .12em;transform:rotate(-4deg)}
</style></head><body><div class="c">${body}</div></body></html>`;

// Sobre centrado (las tiendas redondean las esquinas del ícono)
const sobre = (s, pct, dx = 0.03) => `<img src="${SOBRE}" style="height:${s * pct}px;transform:translate(${s * dx}px,${s * 0.01}px)">`;
// Logo con la etiqueta BINDER (opción A)
const lockup = (w, dark) => `<div class="lock" style="width:${w}px"><img src="${dark ? LOGO_DARK : LOGO}">
  <span class="tag" style="font-size:${w * 0.075}px;border-width:${Math.max(2, w * 0.0045)}px;box-shadow:${w * 0.008}px ${w * 0.008}px 0 ${dark ? C.orange : C.ink}">BINDER</span></div>`;

const jobs = [
  // Ícono principal: sobre sobre amarillo, sin transparencia (exigencia de Apple)
  ['resources/icon.png', 1024, 1024, s => page(s, s, sobre(s, 0.78), C.yellow)],
  // Android adaptable: el sobre dentro de la zona segura (66 %) y el fondo aparte
  ['resources/icon-foreground.png', 1024, 1024, s => page(s, s, sobre(s, 0.56, 0.02), 'transparent'), true],
  ['resources/icon-background.png', 1024, 1024, s => page(s, s, '', C.yellow)],
  // Pantalla de inicio (al abrir la app)
  ['resources/splash.png', 2732, 2732, s => page(s, s, lockup(s * 0.42, false), C.cream)],
  ['resources/splash-dark.png', 2732, 2732, s => page(s, s, lockup(s * 0.42, true), C.ink)],
  // Páginas web (legales y soporte) y vista previa al compartir links
  ['public/icons/icon-512.png', 512, 512, s => page(s, s, sobre(s, 0.78), C.yellow)],
  ['public/icons/icon-192.png', 192, 192, s => page(s, s, sobre(s, 0.78), C.yellow)],
  ['public/icons/maskable-512.png', 512, 512, s => page(s, s, sobre(s, 0.58, 0.02), C.yellow)],
  ['public/icons/apple-touch-icon.png', 180, 180, s => page(s, s, sobre(s, 0.78), C.yellow)],
  ['public/icons/favicon-32.png', 32, 32, s => page(s, s, sobre(s, 0.92, 0.02), C.yellow)],
  ['public/icons/favicon-16.png', 16, 16, s => page(s, s, sobre(s, 0.96, 0), C.yellow)],
  ['public/brand/og-image.png', 1200, 630, () => page(1200, 630, lockup(760, false), C.cream)],
];

// ---- Proyectos nativos (si existen: npx cap add ios / android) ----
const RES = 'android/app/src/main/res';
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
// Ícono redondo de Android y el ícono blanco de la barra de notificaciones
const round = (s, pct) => `<div style="width:${s}px;height:${s}px;border-radius:50%;background:${C.yellow};display:flex;align-items:center;justify-content:center">${sobre(s, pct, 0.02)}</div>`;
const silhouette = s => `<img src="${SOBRE}" style="height:${s * 0.92}px;filter:brightness(0) invert(1)">`;
const splashAt = (w, h, dark) => page(w, h, lockup(Math.min(w, h) * 0.62, dark), dark ? C.ink : C.cream);
if (existsSync(RES)) {
  for (const [d, k] of Object.entries(DENS)) {
    jobs.push([`${RES}/mipmap-${d}/ic_launcher.png`, 48 * k, 48 * k, s => page(s, s, sobre(s, 0.78), C.yellow)]);
    jobs.push([`${RES}/mipmap-${d}/ic_launcher_round.png`, 48 * k, 48 * k, s => page(s, s, round(s, 0.66), 'transparent'), true]);
    jobs.push([`${RES}/mipmap-${d}/ic_launcher_foreground.png`, 108 * k, 108 * k, s => page(s, s, sobre(s, 0.56, 0.02), 'transparent'), true]);
    mkdirSync(`${RES}/drawable-${d}`, { recursive: true });
    jobs.push([`${RES}/drawable-${d}/ic_stat_goodpull.png`, 24 * k, 24 * k, s => page(s, s, silhouette(s), 'transparent'), true]);
  }
  const SPL = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
  for (const [d, [w, h]] of Object.entries(SPL)) {
    jobs.push([`${RES}/drawable-port-${d}/splash.png`, w, h, () => splashAt(w, h, false)]);
    jobs.push([`${RES}/drawable-land-${d}/splash.png`, h, w, () => splashAt(h, w, false)]);
  }
  jobs.push([`${RES}/drawable/splash.png`, 480, 320, () => splashAt(480, 320, false)]);
  writeFileSync(`${RES}/values/ic_launcher_background.xml`, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${C.yellow}</color>\n    <color name="splash_background">${C.cream}</color>\n</resources>\n`);
}
const XC = 'ios/App/App/Assets.xcassets';
if (existsSync(XC)) {
  // Apple: ícono de 1024 px SIN transparencia (la página es opaca, así que el PNG sale sin canal alfa)
  jobs.push([`${XC}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 1024, s => page(s, s, sobre(s, 0.78), C.yellow)]);
  jobs.push([`${XC}/Splash.imageset/splash-2732x2732.png`, 2732, 2732, s => splashAt(s, s, false)]);
  jobs.push([`${XC}/Splash.imageset/splash-2732x2732-dark.png`, 2732, 2732, s => splashAt(s, s, true)]);
  const img = (f, dark) => ({ idiom: 'universal', filename: f, ...(dark ? { appearances: [{ appearance: 'luminosity', value: 'dark' }] } : {}) });
  writeFileSync(`${XC}/Splash.imageset/Contents.json`, JSON.stringify({ images: [img('splash-2732x2732.png'), img('splash-2732x2732-dark.png', true)], info: { version: 1, author: 'xcode' } }, null, 2));
}

mkdirSync('resources', { recursive: true }); mkdirSync('public/icons', { recursive: true }); mkdirSync('public/brand', { recursive: true });
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
for (const [out, w, h, fn, transparent] of jobs) {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.setContent(fn(w, h));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForFunction(() => [...document.images].every(i => i.complete));
  await p.screenshot({ path: out, omitBackground: Boolean(transparent) });
  await p.close();
  console.log('✓', out);
}
await browser.close();
