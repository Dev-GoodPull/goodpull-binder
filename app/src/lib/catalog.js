// Cómo se organiza el catálogo de TCGplayer en la app:
//  - Series (Mega Evolution, Scarlet & Violet…) → sus expansiones → subcolecciones (Trainer Gallery…)
//  - Una "carta" = un número dentro de un set. TCGplayer vende algunas versiones como producto aparte
//    (Poké Ball, Master Ball, Love Ball, patrón de Energía…): se agrupan bajo la misma carta.
import { sortedPrices, subLabel } from './format.js';

// Idioma en que se muestran los nombres. Si coleccionas en español, se usan los nombres oficiales en español
// (cuando existen) y el nombre en inglés queda de apoyo.
let DISPLAY = 'EN';
export const setDisplayLang = l => { DISPLAY = l === 'ES' ? 'ES' : 'EN'; };
export const showsSpanish = () => DISPLAY === 'ES';

// ---------- Series ----------
export const SERIES_ORDER = [
  'Mega Evolution', 'Scarlet & Violet', 'Sword & Shield', 'Sun & Moon', 'XY', 'Black & White',
  'HeartGold SoulSilver', 'Platinum', 'Diamond & Pearl', 'EX', 'e-Card', 'Neo', 'Clásicas (WotC)',
  'Promos y productos especiales', 'Otras',
];

const BY_NAME = {
  'Clásicas (WotC)': ['Base Set', 'Base Set (Shadowless)', 'Jungle', 'Fossil', 'Base Set 2', 'Team Rocket', 'Gym Heroes', 'Gym Challenge', 'Legendary Collection', 'Southern Islands', 'WoTC Promo', 'Best of Promos'],
  'Neo': ['Neo Genesis', 'Neo Discovery', 'Neo Revelation', 'Neo Destiny'],
  'e-Card': ['Expedition', 'Aquapolis', 'Skyridge', 'e-Reader Sample Cards'],
  'Diamond & Pearl': ['Diamond and Pearl', 'Mysterious Treasures', 'Secret Wonders', 'Great Encounters', 'Majestic Dawn', 'Legends Awakened', 'Stormfront', 'Diamond and Pearl Promos', 'DP Trainer Kit: Manaphy & Lucario'],
  'Platinum': ['Platinum', 'Rising Rivals', 'Supreme Victors', 'Arceus'],
  'HeartGold SoulSilver': ['HeartGold SoulSilver', 'Unleashed', 'Undaunted', 'Triumphant', 'Call of Legends', 'HGSS Promos', 'HGSS Trainer Kit: Gyarados & Raichu'],
  'Black & White': ['Black and White', 'Emerging Powers', 'Noble Victories', 'Next Destinies', 'Dark Explorers', 'Dragons Exalted', 'Dragon Vault', 'Boundaries Crossed', 'Plasma Storm', 'Plasma Freeze', 'Plasma Blast', 'Legendary Treasures', 'Legendary Treasures: Radiant Collection', 'Black and White Promos', 'BW Trainer Kit: Excadrill & Zoroark'],
  'XY': ['Kalos Starter Set', 'Double Crisis', 'Generations', 'Generations: Radiant Collection'],
  'Sun & Moon': ['Shining Legends', 'Dragon Majesty', 'Hidden Fates', 'Hidden Fates: Shiny Vault', 'Detective Pikachu'],
  'Sword & Shield': ["Champion's Path", 'Shining Fates', 'Shining Fates: Shiny Vault', 'Celebrations', 'Celebrations: Classic Collection', 'Pokemon GO', "McDonald's 25th Anniversary Promos"],
};
const NAME_TO_SERIES = new Map(Object.entries(BY_NAME).flatMap(([s, names]) => names.map(n => [n.toLowerCase(), s])));
const PROMO = /promo|mcdonald|jumbo|miscellaneous|championship|prize pack|blister|deck exclusives|battle academy|pop series|burger king|kids wb|trick or trade|calendar|world collection|rumble|trading card game classic|my first battle|first partner|player placement|exclusives|league/i;

// Respaldo por fecha (sets japoneses u otros sin nombre conocido)
const ERAS = [
  ['2025-09-01', 'Mega Evolution'], ['2023-03-01', 'Scarlet & Violet'], ['2020-02-01', 'Sword & Shield'],
  ['2017-02-01', 'Sun & Moon'], ['2014-02-01', 'XY'], ['2011-04-01', 'Black & White'], ['2010-02-01', 'HeartGold SoulSilver'],
  ['2009-02-01', 'Platinum'], ['2007-05-01', 'Diamond & Pearl'], ['2003-06-01', 'EX'], ['2001-09-01', 'e-Card'],
  ['2000-12-01', 'Neo'], ['1900-01-01', 'Clásicas (WotC)'],
];

export function seriesOf(set) {
  const name = set?.name || '';
  if (set?.series) return set.series;
  if (/^MEE?\d*:/.test(name)) return 'Mega Evolution';
  if (/^SVE?\d*:/.test(name)) return 'Scarlet & Violet';
  if (/^SWSH\d*:/.test(name)) return 'Sword & Shield';
  if (/^SM\b/.test(name)) return 'Sun & Moon';
  if (/^XY\b/.test(name)) return 'XY';
  if (/^EX\b/.test(name)) return 'EX';
  const known = NAME_TO_SERIES.get(name.toLowerCase());
  if (known) return known;
  if (PROMO.test(name) || /trainer kit/i.test(name)) return 'Promos y productos especiales';
  if (set?.published_on) {
    const d = String(set.published_on).slice(0, 10);
    return (ERAS.find(([from]) => d >= from) || [null, 'Otras'])[1];
  }
  return 'Otras';
}

// Código corto de la expansión (SV08, ME02…) y si es especial (Prismatic, 151, Ascended Heroes…)
export function setCode(set) {
  const m = /^([A-Z]+\d+[a-z]?):/.exec(set?.name || '');
  return m ? m[1] : null;
}
export function isSpecialSet(set) {
  return /^(ME|SV|SWSH):\s/.test(set?.name || '') && !/promo/i.test(set?.name || '');
}

// Nombre para mostrar: sin el prefijo de serie ("SV08: Surging Sparks" → "Surging Sparks"), en español si corresponde
export function setTitle(set) {
  if (DISPLAY === 'ES' && set?.name_es) return set.name_es;
  return setTitleEn(set);
}
export function setTitleEn(set) {
  return (set?.name || '').replace(/^[A-Z]+\d*[a-z]?:\s*/, '').replace(/^(SM|XY)\s*-\s*/, '');
}

// Subcolecciones que pertenecen a otra expansión
const SUBSET = /(?::\s*|\s+)(Trainer Gallery|Galarian Gallery|Shiny Vault|Classic Collection|Radiant Collection)$/i;
export function parentNameOf(set) {
  const n = set?.name || '';
  return SUBSET.test(n) ? n.replace(SUBSET, '').trim() : null;
}
// Master Set completo: además de las subcolecciones (Classic Collection, Trainer Gallery…),
// algunos sets suman promos que vienen en otro grupo del catálogo.
export const MASTER_EXTRAS = {
  'ME: 30th Celebration': [{ group: 'ME: Mega Evolution Promo', match: /\(30th Celebration\)/i, label: 'Promos 30 aniversario' }],
};

export const SUBSET_ES = {
  'trainer gallery': 'Galería de Entrenadores', 'galarian gallery': 'Galería de Galar', 'shiny vault': 'Bóveda Variocolor',
  'classic collection': 'Colección Clásica', 'radiant collection': 'Colección Radiante',
};
export function subsetLabel(set) {
  const m = SUBSET.exec(set?.name || '');
  if (!m) return null;
  return DISPLAY === 'ES' ? (SUBSET_ES[m[1].toLowerCase()] || m[1]) : m[1];
}

// Arma la lista: series en orden, expansiones (más nuevas primero) y sus subcolecciones debajo
export function organizeSets(sets) {
  const byName = new Map(sets.map(s => [s.name, s]));
  const children = new Map();
  const top = [];
  for (const s of sets) {
    const parent = parentNameOf(s);
    if (parent && byName.has(parent)) {
      const k = byName.get(parent).group_id;
      if (!children.has(k)) children.set(k, []);
      children.get(k).push(s);
    } else top.push(s);
  }
  const groups = new Map();
  for (const s of top) {
    const ser = seriesOf(s);
    if (!groups.has(ser)) groups.set(ser, []);
    groups.get(ser).push(s);
  }
  const newestFirst = (a, b) => String(b.published_on || '').localeCompare(String(a.published_on || '')) || b.group_id - a.group_id;
  return [...groups.entries()]
    .sort((a, b) => SERIES_ORDER.indexOf(a[0]) - SERIES_ORDER.indexOf(b[0]))
    .map(([series, list]) => [series, list.sort(newestFirst).map(s => ({ set: s, subsets: (children.get(s.group_id) || []).sort(newestFirst) }))]);
}

// ---------- Cartas y variantes ----------
const VARIANT_ES = {
  'poke ball pattern': 'Poké Ball', 'master ball pattern': 'Master Ball', 'energy symbol pattern': 'Energía',
  'poke ball': 'Poké Ball', 'great ball': 'Great Ball', 'ultra ball': 'Ultra Ball', 'master ball': 'Master Ball',
  'dusk ball': 'Dusk Ball', 'love ball': 'Love Ball', 'friend ball': 'Friend Ball', 'quick ball': 'Quick Ball',
  'team rocket': 'Team Rocket', 'cosmos holo': 'Cosmos Holo', 'cracked ice holo': 'Cracked Ice', 'non-holo': 'No holo',
};
// Nombre sin el número (" - 091/217", " - BW28") ni los textos finales entre ( ) o [ ]
const NUM_IN_NAME = /\s+-\s+[A-Za-z]*\d+[A-Za-z]?(?:\/[A-Za-z]*\d+[A-Za-z]?)?(?=\s*(?:$|[([]))/;
const TAIL = /(?:\s*(?:\([^()]*\)|\[[^\]]*\]))+\s*$/;
const noNumber = name => String(name || '').replace(NUM_IN_NAME, '');
export function baseName(p) { return noNumber(p?.name).replace(TAIL, '').replace(/\s{2,}/g, ' ').trim(); }

// Textos que distinguen una versión: "(Poke Ball Pattern)", "(Worlds 11) [Staff]", "(Cosmos Holo)"…
function extras(name) {
  const m = TAIL.exec(noNumber(name));
  if (!m) return [];
  return [...m[0].matchAll(/\(([^()]*)\)|\[([^\]]*)\]/g)]
    .map(x => (x[1] ?? x[2]).trim())
    // "(#17 Non-Holo)" en los kits: el número sobra; "(#15 Charizard Stamped)" en Battle Academy: se mantiene
    .map(t => (/^#\s*\d+[a-z]?\s*((reverse\s*)?(non-)?holo)?$/i.test(t) ? t.replace(/^#\s*\d+[a-z]?\s*/i, '') : t))
    .filter(Boolean);
}
export function variantSuffix(name = '') {
  const e = extras(name);
  return e.length ? e[e.length - 1] : '';
}
export function variantLabel(p) {
  return extras(p?.name).map(e => VARIANT_ES[e.toLowerCase()] || e).join(' · ');
}
const VARIANT_RANK = ['', 'poke ball pattern', 'poke ball', 'energy symbol pattern', 'great ball', 'ultra ball', 'friend ball', 'love ball', 'quick ball', 'dusk ball', 'master ball pattern', 'master ball', 'team rocket'];
const rankOf = p => { const i = VARIANT_RANK.indexOf(extras(p.name).join(' ').toLowerCase()); return i === -1 ? 50 : i; };

// Nombre de la carta para mostrar (en español si coleccionas en español y existe la traducción oficial)
export function cardName(p) {
  if (DISPLAY === 'ES' && p?.name_es) return p.name_es;
  return cardNameEn(p);
}
// El otro nombre, para mostrarlo en chico debajo (o '' si es igual)
export function altName(p) {
  if (DISPLAY !== 'ES' || !p?.name_es) return '';
  const en = cardNameEn(p);
  return en.toLowerCase() === p.name_es.toLowerCase() ? '' : en;
}
// Nombre limpio de la carta: sin número ni variante (se mantienen textos que identifican la carta, ej. "Delta Species")
export function cardNameEn(p) {
  let n = noNumber(p?.name).trim();
  for (;;) {
    const m = /\s*(?:\(([^()]*)\)|\[([^\]]*)\])\s*$/.exec(n);
    if (!m) break;
    const t = (m[1] ?? m[2]).trim();
    if (VARIANT_ES[t.toLowerCase()] || /pattern|ball\b|^#\s*\d|stamp|staff|top \d|finalist|place|champion|worlds|battle road|prerelease|league|holiday calendar/i.test(t)) n = n.slice(0, m.index); else break;
  }
  return n.replace(/\s{2,}/g, ' ').trim();
}

const normNumber = n => String(n || '').toLowerCase().replace(/\s+/g, '').split('/').map(x => x.replace(/^([a-z]*)0+(\d)/, '$1$2')).join('/');
// Una carta = mismo número y mismo nombre base dentro del set (en los kits, dos cartas distintas comparten número)
export const cardKey = p => (p.number ? `${p.group_id}|${normNumber(p.number)}|${baseName(p).toLowerCase()}` : `${p.group_id}|p${p.product_id}`);

// Agrupa los productos de un set en cartas (por número). Devuelve [{ key, base, members }]
export function groupCards(products) {
  const m = new Map();
  for (const p of products) {
    if (p.kind !== 'card') continue;
    const k = cardKey(p);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(p);
  }
  return [...m.entries()].map(([key, members]) => {
    members.sort((a, b) => rankOf(a) - rankOf(b) || a.name.length - b.name.length);
    return { key, base: members[0], members };
  }).sort((a, b) => (a.base.number_sort ?? 1e9) - (b.base.number_sort ?? 1e9)
    || String(a.base.number || '').localeCompare(String(b.base.number || ''))
    || a.base.product_id - b.base.product_id);
}

// Todas las versiones coleccionables de una carta: cada producto × cada impresión (Normal, Reverse, Holo…)
export function cardVariants(members) {
  const out = [];
  for (const p of members) {
    const pr = sortedPrices(p);
    const subs = pr.length ? pr : [{ sub_type: 'Normal', market_usd: null }];
    const vl = variantLabel(p);
    for (const s of subs) {
      out.push({
        product: p, sub: s.sub_type, usd: s.market_usd,
        label: vl ? (subs.length > 1 ? `${vl} · ${subLabel(s.sub_type)}` : vl) : subLabel(s.sub_type),
        short: vl || ({ 'Reverse Holofoil': 'Reverse', 'Holofoil': 'Holo', 'Normal': 'Normal' }[s.sub_type] || subLabel(s.sub_type)),
      });
    }
  }
  return out;
}

// Producto sellado propio (no está en el catálogo): se arma un "producto" con el nombre que escribió el usuario
export const customProduct = row => ({
  product_id: 'c:' + (row.id || row.custom_name), custom: true, kind: 'sealed', name: row.custom_name,
  group_id: null, prices: [], image_url: null,
});

// Imágenes de TCGdex (respaldo cuando TCGplayer no responde, y el símbolo de cada expansión).
// set.dex = "sv/sv08.5" (lo agrega el actualizador desde la base pública de TCGdex)
const DEX = 'https://assets.tcgdex.net';
const okDex = d => typeof d === 'string' && /^[\w.-]+\/[\w.-]+$/.test(d);
export function setSymbolUrl(set) {
  return okDex(set?.dex) ? `${DEX}/univ/${set.dex}/symbol.webp` : null;
}
export function dexImageUrl(p, quality = 'low') {
  const dex = p?.set?.dex, num = String(p?.number || '').split('/')[0].trim();
  if (!okDex(dex) || !/^[A-Za-z]{0,4}\d{1,4}[a-z]?$/.test(num) || p?.set?.language === 'JP') return null;
  return `${DEX}/en/${dex}/${num}/${quality}.webp`;
}
