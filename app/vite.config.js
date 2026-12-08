import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

// Política de seguridad de contenido: la app solo puede cargar código, datos e imágenes
// de los orígenes que necesita. Si alguien lograra inyectar código, no podría enviarlo a otro sitio.
function csp(env) {
  const supa = env.VITE_SUPABASE_URL ? new URL(env.VITE_SUPABASE_URL).origin : ''
  // Catálogo en otro sitio (ej. Cloudflare Pages)
  const catalog = env.VITE_CATALOG_URL ? new URL(env.VITE_CATALOG_URL).origin : ''
  // Registro de errores (opcional): el DSN es https://clave@oXXXX.ingest.sentry.io/123
  const sentry = env.VITE_SENTRY_DSN ? new URL(env.VITE_SENTRY_DSN).origin : ''
  // CAPTCHA (opcional): Cloudflare Turnstile
  const turnstile = env.VITE_TURNSTILE_SITE_KEY ? 'https://challenges.cloudflare.com' : ''
  const directives = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'wasm-unsafe-eval'", turnstile].filter(Boolean), // wasm: lector de números del escáner
    'worker-src': ["'self'", 'blob:'],
    'connect-src': ["'self'", supa, catalog, supa && supa.replace('https://', 'wss://'), sentry, turnstile, 'data:', 'blob:'].filter(Boolean),
    'frame-src': [turnstile || "'none'"],
    'img-src': ["'self'", 'data:', 'blob:', 'https://tcgplayer-cdn.tcgplayer.com', 'https://*.tcgplayer.com', 'https://assets.tcgdex.net'],
    'style-src': ["'self'"],
    'font-src': ["'self'"],
    'media-src': ["'self'", 'blob:', 'mediastream:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  }
  return Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ')
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // Nunca publicar la versión demo por error: en producción exige la base de datos configurada
  if (mode === 'production' && env.VITE_ALLOW_DEMO !== 'true') {
    if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) {
      throw new Error('Falta VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY en .env. (Para compilar la demo usa VITE_ALLOW_DEMO=true)')
    }
    if (!/^https:\/\//.test(env.VITE_SUPABASE_URL)) throw new Error('VITE_SUPABASE_URL debe empezar con https://')
    if (/service_role/.test(atobSafe(env.VITE_SUPABASE_ANON_KEY))) {
      throw new Error('¡Pusiste la service_role key en la app! Usa la "anon public" key. La service_role nunca va en la app.')
    }
  }

  return {
    plugins: [
      react(),
      {
        name: 'binder-csp',
        apply: 'build',
        transformIndexHtml: html => html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp(env)}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`,
        ),
      },
      {
        // El catálogo de la demo (public/demo, ~12 MB) solo va en la demo, nunca en la app real
        name: 'binder-strip-demo',
        apply: 'build',
        writeBundle(opts) {
          if (env.VITE_SUPABASE_URL && env.VITE_ALLOW_DEMO !== 'true') fs.rmSync(path.join(opts.dir, 'demo'), { recursive: true, force: true })
        },
      },
    ],
    base: './', // permite abrir el build desde cualquier carpeta (web, Capacitor iOS/Android)
    server: { fs: { allow: ['..'] } }, // goodpull.config.json vive en la raíz del proyecto
    build: { sourcemap: false },
  }
})

// Lee el contenido de la key (JWT) para detectar si es la service_role
function atobSafe(jwt = '') {
  try { return Buffer.from(String(jwt).split('.')[1] || '', 'base64').toString('utf8') } catch { return '' }
}
