// Genera las páginas legales y de soporte con TUS datos (goodpull.config.json):
//   · app/public/legal/   → copias dentro de la app (siempre disponibles, también sin internet)
//   · site/ (raíz)        → sitio público para Cloudflare Pages (privacidad, términos, soporte, eliminar cuenta)
// Lo que falte en goodpull.config.json aparece marcado en amarillo como [completar: …].
// Uso: node app/scripts/build-site.mjs   (también corre solo antes de cada compilación de la app)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(APP, '..');
const cfg = JSON.parse(readFileSync(join(ROOT, 'goodpull.config.json'), 'utf8'));
const SRC = join(APP, 'legal-src');

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clp = n => '$' + Math.round(n).toLocaleString('es-CL');
const todo = what => `<mark class="todo">[completar: ${what}]</mark>`;
let missing = [];
const val = (v, what) => (v ? esc(v) : (missing.push(what), todo(what)));

const domain = (cfg.domain || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
const support = cfg.supportEmail || '';
const values = {
  appName: esc(cfg.app.name), proName: esc(cfg.app.proName),
  holder: val(cfg.legal.holder, 'titular (nombre o razón social)'),
  rut: val(cfg.legal.rut, 'RUT'),
  address: val(cfg.legal.address, 'dirección'),
  city: esc(cfg.legal.city || 'Santiago, Chile'),
  dataRegion: esc(cfg.legal.dataRegion || 'São Paulo, Brasil'),
  supportEmail: val(support, 'correo de soporte'),
  privacyEmail: cfg.legal.privacyEmail ? esc(cfg.legal.privacyEmail) : val(support, 'correo de soporte'),
  lastUpdated: val(cfg.legal.lastUpdated, 'fecha de publicación'),
  freePurchases: cfg.plans.free.purchases, freeSales: cfg.plans.free.sales, freeScans: cfg.plans.free.scansTrial,
  priceMonthly: clp(cfg.plans.prices.monthly) + ' al mes', priceYearly: clp(cfg.plans.prices.yearly) + ' al año',
  trialDays: cfg.plans.prices.trialDays,
  siteUrl: domain ? `https://${domain}/` : '',
};
missing = [...new Set(missing)];
const draft = missing.length
  ? `<p class="draft"><strong>Borrador.</strong> Faltan datos en <code>goodpull.config.json</code>: ${missing.map(esc).join(', ')}. Complétalos y revisa los textos con un abogado antes de publicar la app.</p>`
  : '';

const layout = readFileSync(join(SRC, '_layout.html'), 'utf8');
const pages = readdirSync(SRC).filter(f => f.endsWith('.html') && !f.startsWith('_'));
const fill = (tpl, extra) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in extra ? extra[k] : k in values ? values[k] : `{{${k}}}`));

function build(outDir, { root, home, includeIndex }) {
  mkdirSync(outDir, { recursive: true });
  for (const f of pages) {
    if (f === 'index.html' && !includeIndex) continue;
    const src = readFileSync(join(SRC, f), 'utf8');
    const title = (/<!--\s*title:\s*(.*?)\s*-->/.exec(src) || [])[1] || cfg.app.name;
    const content = fill(src.replace(/<!--[\s\S]*?-->\n?/, ''), {});
    writeFileSync(join(outDir, f), fill(layout, { pageTitle: esc(title), content, draft, root, assets: '', home }));
  }
  copyFileSync(join(SRC, 'legal.css'), join(outDir, 'legal.css'));
  mkdirSync(join(outDir, 'fonts'), { recursive: true });
  for (const f of readdirSync(join(SRC, 'fonts'))) copyFileSync(join(SRC, 'fonts', f), join(outDir, 'fonts', f));
}

// 1) Dentro de la app (las imágenes ya están en app/public/brand e icons)
build(join(APP, 'public', 'legal'), { root: '../', home: 'terminos.html', includeIndex: false });

// 2) Sitio público (Cloudflare Pages: carpeta "site")
const SITE = join(ROOT, 'site');
rmSync(SITE, { recursive: true, force: true });
build(SITE, { root: '', home: 'index.html', includeIndex: true });
for (const dir of ['brand', 'icons']) {
  mkdirSync(join(SITE, dir), { recursive: true });
  for (const f of readdirSync(join(APP, 'public', dir))) copyFileSync(join(APP, 'public', dir, f), join(SITE, dir, f));
}
writeFileSync(join(SITE, '_headers'), `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'\n`);
console.log(`Páginas legales listas (app y site/).${missing.length ? ' Faltan: ' + missing.join(', ') : ' Todos los datos completos.'}`);
