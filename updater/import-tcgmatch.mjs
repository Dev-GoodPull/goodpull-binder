// Importa solo los precios Chile de TCGMatch (sin volver a descargar TCGplayer)
// Uso: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node import-tcgmatch.mjs precios.csv
import { createClient } from '@supabase/supabase-js';
import { importTcgmatch } from './sources/tcgmatch.mjs';

const src = process.argv[2] || process.env.TCGMATCH_FEED;
if (!src) { console.error('Indica el archivo o URL: node import-tcgmatch.mjs precios.csv'); process.exit(1); }
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const r = await importTcgmatch(db, src);
console.log(`Listo: ${r.matched} de ${r.total} precios cruzados.`);
if (r.missed.length) console.log('Sin cruce (revisa nombre de set o número):\n' + r.missed.map(m => `  ${m.set} · ${m.number} · ${m.language}`).join('\n'));
