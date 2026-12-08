import { CONFIG } from './config.js';

// Nombre de la app (se cambia en goodpull.config.json)
export const APP_NAME = CONFIG.app.name;
export const PRO_NAME = CONFIG.app.proName;
export const TAGLINE = 'Tu colección de cartas TCG: lo que tienes, lo que te falta y cuánto vale hoy.';
// Aviso obligatorio: no somos parte de las marcas de las cartas
export const DISCLAIMER = `${APP_NAME} es una app independiente. No está afiliada, patrocinada ni aprobada por The Pokémon Company, Nintendo, Creatures, GAME FREAK ni TCGplayer. Los nombres e imágenes de las cartas pertenecen a sus dueños.`;
