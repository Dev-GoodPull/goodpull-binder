// Regenera updater/data/es-names.json (nombres oficiales en español) desde TCGdex.
// Uso:  git clone --depth 1 --filter=blob:none --sparse https://github.com/tcgdex/cards-database.git /tmp/tcgdex
//       (cd /tmp/tcgdex && git sparse-checkout set --no-cone '/data/*')
//       node build-es-names.mjs /tmp/tcgdex/data
// El workflow .github/workflows/es-names.yml lo hace solo cada semana.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSpanishNames } from './sources/tcgdex.mjs';

const dataDir = process.argv[2];
if (!dataDir || !fs.existsSync(dataDir)) { console.error('Uso: node build-es-names.mjs <carpeta data de tcgdex>'); process.exit(1); }
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'es-names.json');
const es = buildSpanishNames(dataDir);
if (Object.keys(es.sets).length < 100) { console.error('Muy pocos sets en español; no se reemplaza el archivo.'); process.exit(1); }
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(es));
console.log(`Sets: ${Object.keys(es.sets).length} · cartas por producto: ${Object.keys(es.products).length} · por número: ${Object.keys(es.numbers).length} · rutas de imágenes: ${Object.keys(es.dex).length}`);
