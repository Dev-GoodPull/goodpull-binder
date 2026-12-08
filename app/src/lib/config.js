// Configuración del negocio (un solo archivo en la raíz del proyecto: goodpull.config.json)
import cfg from '../../../goodpull.config.json';

export const CONFIG = cfg;
export const FREE_LIMITS = cfg.plans.free;
export const PRICES = cfg.plans.prices;
