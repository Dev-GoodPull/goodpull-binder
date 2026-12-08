// Descargar mis datos (derecho de portabilidad, Ley 21.719): un CSV que abre en Excel
const esc = v => {
  const s = v == null ? '' : String(v);
  // Evita que Excel ejecute fórmulas escondidas en textos (inyección CSV)
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[";\n,]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const toCsv = (head, rows) => [head.join(';'), ...rows.map(r => r.map(esc).join(';'))].join('\r\n');

export function buildExport({ items, purchases, sales, wishlist }, valueOf) {
  const col = toCsv(
    ['Tipo', 'Set', 'Numero', 'Nombre', 'Nombre en español', 'Variante', 'Idioma', 'Estado', 'Graduacion', 'Cantidad', 'Valor unitario CLP', 'Pagado unitario CLP', 'Precio propio CLP', 'Notas'],
    items.filter(i => i.product).map(i => [i.product.kind === 'sealed' ? 'Sellado' : 'Carta', i.product.set?.name, i.product.number, i.product.name, i.product.name_es || '', i.sub_type, i.language, i.condition, i.graded, i.quantity, Math.round(valueOf(i)), i.price_paid_clp, i.manual_price_clp, i.notes]),
  );
  const pur = toCsv(['Fecha', 'Descripcion', 'Tienda', 'Total CLP', 'Notas'], purchases.map(p => [p.day, p.description, p.store, p.total_clp, p.notes]));
  const sal = toCsv(['Fecha', 'Set', 'Numero', 'Nombre', 'Variante', 'Cantidad', 'Recibido CLP', 'Comision CLP', 'Costo unitario CLP', 'Canal', 'Notas'],
    sales.filter(s => s.product).map(s => [s.day, s.product.set?.name, s.product.number, s.product.name, s.sub_type, s.quantity, s.price_clp, s.fees_clp, s.cost_clp, s.channel, s.notes]));
  const wis = toCsv(['Set', 'Numero', 'Nombre', 'Variante'], wishlist.filter(w => w.product).map(w => [w.product.set?.name, w.product.number, w.product.name, w.sub_type]));
  return '﻿' + ['# COLECCION', col, '', '# COMPRAS', pur, '', '# VENTAS', sal, '', '# DESEOS', wis].join('\r\n');
}

// Guarda o comparte el archivo (en la app instalada abre el menú nativo para guardarlo o enviarlo)
export async function saveFile(name, text) {
  const { shareFile } = await import('./share.js');
  await shareFile(name, new Blob([text], { type: 'text/csv' }), { title: name });
}
