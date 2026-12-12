// Link público de la vitrina: binder.goodpull.cl/v/<nombre>.
// En la versión de prueba (workers.dev) se usa el mismo sitio, para poder probarlo antes del lanzamiento.
export const publicBase = () => (typeof location !== 'undefined' && /\.workers\.dev$/.test(location.hostname) ? location.origin : 'https://binder.goodpull.cl');
export const publicUrl = slug => `${publicBase()}/v/${slug}`;

// Sugiere un nombre de link a partir del alias: "Edu TCG" → "edu-tcg"
export function slugify(text) {
  const s = String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 30);
  return s.length >= 3 ? s : '';
}

// Foto de una carta que se puede dibujar en un canvas (PDF, imagen para Instagram):
// TCGplayer no da permiso directo, así que se pide por el puente /img/ del sitio.
export const IMG_PROXY = import.meta.env.VITE_IMG_PROXY || (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? '/img/' : null);
export const proxiedPhoto = (id, size = '400w') => (IMG_PROXY && /^\d+$/.test(String(id)) ? `${IMG_PROXY}${id}_${size}.jpg` : null);
