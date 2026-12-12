// Planes Gratis y Pro. Los números vienen de goodpull.config.json (y en el servidor, de la tabla app_settings).
import { FREE_LIMITS, PRICES as CFG_PRICES } from './config.js';

export const LIMITS = {
  free: {
    purchases: FREE_LIMITS.purchases, sales: FREE_LIMITS.sales, scansTrial: FREE_LIMITS.scansTrial, showcase: FREE_LIMITS.showcase ?? 10, pdfsMonth: FREE_LIMITS.pdfsMonth ?? 2,
    showcaseEdit: false, master: false, history: false, csvImport: false, profits: false, priceAlerts: false,
  },
  pro: {
    purchases: Infinity, sales: Infinity, scansTrial: Infinity, showcase: Infinity, pdfsMonth: Infinity,
    showcaseEdit: true, master: true, history: true, csvImport: true, profits: true, priceAlerts: true,
  },
};

// Precio de referencia (el precio real lo muestra la tienda: App Store / Google Play)
export const PRICES = CFG_PRICES;

export const COMPARISON = [
  ['Todas las colecciones (inglés, español y japonés)', true, true],
  ['Marcar cartas, progreso y lo que te falta', true, true],
  ['Valor de tu colección en pesos, actualizado cada día', true, true],
  ['Lista de deseos', true, true],
  ['Compartir tu binder como imagen', true, true],
  ['Compras y ventas registradas', `${FREE_LIMITS.purchases} c/u`, 'Ilimitadas'],
  ['Escáner de cartas con la cámara', `${FREE_LIMITS.scansTrial} de prueba`, 'Ilimitado'],
  ['Vitrina para vender y cambiar', `${FREE_LIMITS.showcase ?? 10} cartas`, 'Ilimitada'],
  ['PDF de tu vitrina para compartir', `${FREE_LIMITS.pdfsMonth ?? 2} al mes`, 'Ilimitados'],
  ['Tus precios y tu contacto en la vitrina', false, true],
  ['Modo Master (cada versión por separado)', false, true],
  ['Ganancia por compra y por venta', false, true],
  ['Importar tu colección desde CSV', 'Vista previa', true],
  ['Alertas de precio en tus deseos', false, true],
  ['Gráfico de tu colección e historial de precios', false, true],
];

// Motivo por el que se abre la pantalla Pro (texto del encabezado)
export const REASONS = {
  purchases: `Llegaste a ${FREE_LIMITS.purchases} compras registradas`,
  sales: `Llegaste a ${FREE_LIMITS.sales} ventas registradas`,
  scans: `Usaste tus ${FREE_LIMITS.scansTrial} escaneos de prueba. El escáner es parte de Pro`,
  showcase: `El plan gratis permite ${FREE_LIMITS.showcase ?? 10} cartas en la vitrina`,
  showcaseEdit: 'Tus propios precios y tu contacto en la vitrina son parte de Pro',
  pdfs: `Ya creaste tus ${FREE_LIMITS.pdfsMonth ?? 2} PDF de este mes. Con Pro son ilimitados`,
  master: 'El modo Master es parte de Pro',
  history: 'El historial de precios es parte de Pro',
  csvImport: 'Guardar tu colección importada es parte de Pro',
  profits: 'La ganancia por compra y venta es parte de Pro',
  priceAlerts: 'Las alertas de precio son parte de Pro',
  default: 'Lleva tu colección al siguiente nivel',
};
