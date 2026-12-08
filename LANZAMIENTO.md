# GoodPull Binder · Guía de lanzamiento paso a paso

Sigue los pasos en orden. Cada uno dice qué cuenta crear, qué copiar y dónde pegarlo.
Las claves secretas **nunca** van en el código ni en `goodpull.config.json`: van en los "Secrets" de GitHub y de Supabase.

**Tiempo estimado:** 1 a 2 días de trabajo, más la revisión de Apple (1 a 3 días) y la prueba cerrada de Google (14 días si tu cuenta es personal).

---

## 0. Antes de empezar

### Cuentas que vas a crear
| Servicio | Para qué | Costo |
|---|---|---|
| [Supabase](https://supabase.com) | Base de datos, cuentas, funciones | Gratis para probar · Pro US$25/mes al lanzar |
| [GitHub](https://github.com) | Guardar el código (privado) y la tarea diaria de precios | Gratis |
| [Cloudflare](https://dash.cloudflare.com) | Páginas legales, soporte y (opcional) catálogo | Gratis |
| [Firebase](https://console.firebase.google.com) | Notificaciones push | Gratis |
| [RevenueCat](https://www.revenuecat.com) | Suscripciones Pro | Gratis hasta US$2.500/mes |
| [Resend](https://resend.com) | Correos de la app (códigos de acceso) | Gratis hasta 3.000/mes |
| [Apple Developer](https://developer.apple.com/programs/) | App Store | US$99/año |
| [Google Play Console](https://play.google.com/console) | Play Store | US$25 una vez |
| Telegram (bot) | Tus avisos diarios | Gratis |

Activa la **verificación en dos pasos** en todas (ver `SECURITY.md`).

### Programas en tu Mac
- **Xcode** (App Store, gratis) · **Android Studio** (gratis) · **Node.js 20 o superior** (nodejs.org) · **Git**
- **Supabase CLI:** `brew install supabase/tap/supabase` (si no tienes Homebrew: brew.sh)

### Tu archivo de datos: `goodpull.config.json`
Es el **único** lugar con tus datos de negocio. Lo que esté vacío aparece marcado en amarillo en las páginas legales hasta que lo completes:
`domain`, `supportEmail`, `legal.holder`, `legal.rut`, `legal.address`, `legal.lastUpdated`.
Después de editarlo: `cd app && npm run site` (actualiza las páginas) y vuelve a compilar la app.

---

## 1. Supabase (base de datos)

1. Crea un proyecto nuevo. **Región: São Paulo** (la más cercana a Chile). Guarda la contraseña de la base de datos en tu gestor de contraseñas.
2. **SQL Editor → New query →** pega todo `supabase/schema.sql` → **Run**. (Se puede volver a correr en el futuro sin perder datos.)
3. **Authentication → Sign In / Providers → Email:** "Confirm email" activado y "Secure email change" activado.
4. **Authentication → Emails → Templates:** la app usa **códigos de 6 dígitos** (no links). En las plantillas *Confirm signup*, *Reset password* y *Magic link*, reemplaza el link por el código:
   ```html
   <h2>Tu código de GoodPull Binder</h2>
   <p>Escribe este código en la app: <strong style="font-size:24px">{{ .Token }}</strong></p>
   <p>Vence en 1 hora. Si no lo pediste, ignora este correo.</p>
   ```
5. **Authentication → Emails → SMTP:** conecta **Resend** (paso 1b). El correo por defecto de Supabase envía muy pocos mensajes por hora y solo sirve para probar.
6. **Authentication → Policies (Passwords):** mínimo 8 caracteres, letras y números.
7. **Project Settings → API:** copia `Project URL`, la key **anon public** (va en la app) y la **service_role** (solo para GitHub y funciones; nunca en la app).
8. Al lanzar, pasa a **Pro** (Billing). Incluye respaldos diarios y no se pausa por inactividad.

### 1b. Resend (correos)
1. Crea la cuenta y agrega tu dominio (cuando lo tengas) siguiendo sus instrucciones de DNS.
2. **API Keys → Create** y en Supabase → SMTP: host `smtp.resend.com`, puerto `465`, usuario `resend`, contraseña = esa API key, remitente `no-responder@tu-dominio`.
   *(Sin dominio puedes probar con el remitente de prueba de Resend.)*

---

## 2. GitHub (código y tarea diaria de precios)

1. Crea un repositorio **privado** y sube esta carpeta completa (con GitHub Desktop es lo más fácil).
2. **Settings → Secrets and variables → Actions → New repository secret:**

| Secreto | Valor |
|---|---|
| `SUPABASE_URL` | Project URL de Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Paso 4 |
| `POKEMONTCG_API_KEY` | Opcional: clave gratis de pokemontcg.io (respaldo de precios) |
| `TCGMATCH_FEED` / `TCGMATCH_TOKEN` | Cuando TCGMatch te entregue su archivo de precios |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` | Opcional: catálogo en Cloudflare (paso 5) |

3. **Actions → Actualizar precios → Run workflow.** La primera vez carga las ~217 colecciones en inglés y las japonesas con sus precios (unos 20 a 40 minutos). Después corre sola todos los días a las 18:45 aprox.
4. **Actions → Nombres en español → Run workflow** (después corre sola cada lunes).
5. **Settings → Code security:** activa Dependabot alerts.

---

## 3. Funciones de Supabase (pagos, notificaciones y sugerencias)

En la Terminal de tu Mac, dentro de la carpeta del proyecto:
```bash
supabase login
supabase link --project-ref TU-PROYECTO       # el código que aparece en la URL de Supabase
supabase functions deploy revenuecat-webhook --no-verify-jwt
supabase functions deploy send-push --no-verify-jwt
supabase functions deploy drop-announce --no-verify-jwt
supabase functions deploy feedback                 # sugerencias y reportes desde Cuenta → Ayuda (CON verificación de sesión)
```
`feedback` usa los mismos `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` de abajo: cada sugerencia o reporte te llega al momento por Telegram.
Secretos (cámbialos por los tuyos):
```bash
supabase secrets set REVENUECAT_WEBHOOK_SECRET="$(openssl rand -hex 32)"
supabase secrets set REVENUECAT_SECRET_API_KEY=sk_...               # paso 7
supabase secrets set DROP_WEBHOOK_SECRET="$(openssl rand -hex 32)"  # guárdalo: va en la web de sobres
supabase secrets set FCM_SERVICE_ACCOUNT="$(cat ruta/al/archivo-de-firebase.json)"   # paso 6
supabase secrets set TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=...
```
Para ver una clave que generaste: `supabase secrets list` muestra solo los nombres; por eso cópiala al crearla.

---

## 4. Bot de Telegram (tus avisos)

1. En Telegram busca **@BotFather** → `/newbot` → ponle nombre (ej. *GoodPull Admin*). Te da un **token**.
2. Escríbele cualquier mensaje a tu bot nuevo.
3. Abre en el navegador `https://api.telegram.org/bot<TOKEN>/getUpdates` y copia el número de `"chat":{"id": ...}`.
4. Guarda `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` en GitHub (paso 2) y en Supabase (paso 3).

Recibirás: el resumen diario (usuarios, Pro, errores de la app, espacio de la base de datos), un aviso si algo falla, cada nueva suscripción o baja de Pro y cada aviso de drop enviado.

---

## 5. Cloudflare Pages (páginas legales y soporte)

Apple y Google exigen links públicos de **privacidad**, **soporte** y (Google) **eliminación de cuenta**.
1. Cloudflare → **Workers & Pages → Create → Pages → Connect to Git** → elige tu repositorio.
2. *Build command:* `node app/scripts/build-site.mjs` · *Build output directory:* `site`
3. Queda en `https://<nombre>.pages.dev`. Esas son tus URLs mientras no tengas dominio:
   - `…/privacidad.html` · `…/terminos.html` · `…/soporte.html` · `…/eliminar-cuenta.html`
4. Cuando compres el dominio: **Custom domains → Set up** (ej. `binder.goodpull.cl`) y escríbelo en `goodpull.config.json → domain`.

**Opcional, catálogo en Cloudflare** (descargas ilimitadas gratis): crea un proyecto de Pages vacío llamado `goodpull-binder-catalog`, un API token con permiso *Cloudflare Pages: Edit* y guarda `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` en GitHub. Luego en `app/.env`: `VITE_CATALOG_URL=https://goodpull-binder-catalog.pages.dev/`. Sin esto, el catálogo se sirve desde Supabase Storage y funciona igual.

---

## 6. Firebase (notificaciones push)

1. [Firebase](https://console.firebase.google.com) → **Agregar proyecto** (sin Google Analytics).
2. **Agregar app iOS:** bundle `com.goodpull.binder` → descarga **GoogleService-Info.plist** → cópialo a `app/ios/App/App/` y en Xcode arrástralo a la carpeta *App* (marca "Copy items if needed" y el target *App*).
3. **Agregar app Android:** paquete `com.goodpull.binder` → descarga **google-services.json** → cópialo a `app/android/app/`.
4. **Clave de Apple para notificaciones:** developer.apple.com → Certificates, IDs & Profiles → **Keys → +** → marca *Apple Push Notifications service (APNs)* → descarga el archivo `.p8` (solo se puede descargar una vez) y anota el *Key ID* y tu *Team ID*.
   Firebase → Configuración del proyecto → **Cloud Messaging → Apple app configuration → APNs Authentication Key → Upload**.
5. **Cuenta de servicio:** Firebase → Configuración → **Cuentas de servicio → Generar nueva clave privada** → se descarga un JSON → guárdalo como secreto `FCM_SERVICE_ACCOUNT` (paso 3). Ese archivo es una clave: no lo subas a GitHub.

Sin Firebase la app funciona igual; solo no llegan las notificaciones (las novedades se ven al abrir la app).

---

## 7. Tiendas y suscripciones (RevenueCat)

### App Store Connect
1. **Business → Agreements:** firma *Paid Apps* y completa banco y datos tributarios (sin esto no se puede cobrar).
2. Inscríbete en el **App Store Small Business Program** (comisión 15% en vez de 30%).
3. **Apps → +** → nombre *GoodPull Binder*, idioma principal Español, bundle `com.goodpull.binder`, SKU `goodpull-binder`.
4. **Suscripciones → grupo "GoodPull Binder Pro"** con 2 productos:
   - `binder_pro_monthly` · 1 mes · precio CLP más cercano a $2.990
   - `binder_pro_yearly` · 1 año · precio CLP más cercano a $24.990 · **oferta introductoria: prueba gratis de 1 semana**
5. **Disponibilidad:** Chile y Latinoamérica (no actives la Unión Europea: exige publicar tus datos como comerciante).
6. Textos, capturas, privacidad y notas para el revisor: **`TIENDAS.md`** (listos para copiar).

### Google Play Console
1. **Crear app** → nombre *GoodPull Binder*, idioma Español (Latinoamérica), app gratuita.
2. **Monetizar → Suscripciones:** `binder_pro_monthly` (plan base mensual) y `binder_pro_yearly` (plan base anual + oferta de **prueba gratis de 7 días**).
3. Completa *Contenido de la app* con las respuestas de `TIENDAS.md` (seguridad de datos, clasificación, público objetivo, eliminación de cuenta: `…/eliminar-cuenta.html`).
4. **Prueba cerrada:** con cuenta personal nueva, Google exige **12 testers durante 14 días** antes de publicar. Empieza a juntar testers (amigos, comunidad) desde ya.

### RevenueCat
1. Crea el proyecto y conecta **App Store** (In-App Purchase Key de App Store Connect) y **Google Play** (cuenta de servicio de Google Cloud, siguiendo su asistente).
2. **Entitlement** llamado `pro` → asígnale los 4 productos (2 por tienda).
3. **Offering "default"** con los paquetes *Monthly* y *Annual*.
4. **API keys:** copia las claves públicas de iOS (`appl_…`) y Android (`goog_…`) en `app/.env`; la clave secreta (`sk_…`) va a Supabase como `REVENUECAT_SECRET_API_KEY`.
5. **Integrations → Webhooks:** URL `https://TU-PROYECTO.supabase.co/functions/v1/revenuecat-webhook` y en *Authorization header*: `Bearer <REVENUECAT_WEBHOOK_SECRET>`.

---

## 8. Compilar y subir las apps

```bash
cd app
cp .env.example .env          # completa VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY y las claves de RevenueCat
npm ci
npm run native:setup          # íconos, pantallas de inicio, permisos y ajustes de Apple/Google
npm run cap:sync              # compila la app y la copia a los proyectos de iPhone y Android
```

### iPhone (Xcode)
```bash
npx cap open ios
```
1. **App → Signing & Capabilities:** elige tu *Team*. Verifica que aparezcan **Push Notifications** y **Background Modes → Remote notifications** (si no, agrégalos con *+ Capability*).
2. **General:** Version `1.0.0`, Build `1` (súbelo en cada envío).
3. Elige *Any iOS Device* → **Product → Archive → Distribute App → App Store Connect**.
4. En App Store Connect → **TestFlight:** pruébala en tu iPhone (escáner, compra de prueba, notificaciones). Luego **Enviar a revisión**.

### Android (Android Studio)
```bash
npx cap open android
```
1. **Build → Generate Signed App Bundle → Android App Bundle** → crea tu *keystore* (**guárdalo y su contraseña en un lugar seguro**: sin él no podrás actualizar la app nunca más).
2. Sube el `.aab` a Play Console → **Prueba cerrada** → agrega a tus testers.

Cada vez que cambies algo: `npm run cap:sync`, sube el número de *Build/versionCode* y vuelve a archivar.

---

## 9. Pruebas antes de enviar a revisión
- [ ] Crear cuenta con código, cerrar sesión, entrar, recuperar contraseña.
- [ ] Explorar sin cuenta y que al guardar pida crear cuenta.
- [ ] Escáner con la cámara en un celular real (pide permiso la primera vez): lee nombre y número; en el plan gratis quedan 3 escaneos de prueba y luego pide Pro.
- [ ] Animación del logo al abrir (se salta con un toque) y vibración al tocar el + de una carta.
- [ ] Compra guiada: 1 producto "Abrir ahora" → lista rápida → Terminé → ¡Good pull! → Compartir historia (se abre Instagram).
- [ ] Nueva venta en lote desde Movimientos → Ventas, y venta de un sellado desde Mi colección → Sellados.
- [ ] Cuenta → Enviar sugerencia → te llega por Telegram.
- [ ] Mi colección → Vitrina: agregar repetidas, exportar PDF y abrirlo en WhatsApp; revisar que salgan las fotos de las cartas (si el sitio de fotos no lo permite, salen dibujadas).
- [ ] Crear la página de descarga en binder.goodpull.cl (el QR del PDF apunta ahí) con los botones de App Store y Google Play cuando la app esté publicada.
- [ ] Completar un set chico (ej. Best of Promos) → aparece "¡SET COMPLETO!" (la ventana de reseña de la tienda aparece recién a partir del tercer día de uso).
- [ ] Compra de prueba (TestFlight y prueba cerrada usan pagos de prueba) → se activa Pro → Restaurar compras.
- [ ] Alerta de precio: un deseo con precio objetivo alto → al día siguiente llega la notificación.
- [ ] Aviso de drop (comando de abajo) con "Novedades de drops" activado → llega; en iPhone sin link.
- [ ] Modo avión: la colección se ve y los cambios se sincronizan al volver la señal.
- [ ] Eliminar cuenta.

Probar un aviso de drop a mano:
```bash
curl -X POST https://TU-PROYECTO.supabase.co/functions/v1/drop-announce \
  -H "Authorization: Bearer <DROP_WEBHOOK_SECRET>" -H "Content-Type: application/json" \
  -d '{"id":"prueba-1","title":"Drop de prueba","url":"https://goodpull.cl"}'
```

---

## 10. Lo que hay que agregar en la web de sobres
Pide esto en la conversación de la plataforma web (texto listo para copiar):

> Cuando un drop pase a estado **abierto**, la web debe llamar una sola vez a:
> `POST https://<proyecto-de-binder>.supabase.co/functions/v1/drop-announce`
> con el header `Authorization: Bearer <DROP_WEBHOOK_SECRET>` y el cuerpo
> `{"id": "<id del drop>", "title": "<nombre del drop>", "starts_at": "<fecha ISO>", "url": "<link público del drop>"}`.
> Guardar el secreto como variable de entorno `BINDER_DROP_WEBHOOK_SECRET` (nunca en el código).
> Si la llamada falla, reintentar más tarde (Binder ignora los repetidos por id).
> Además: quitar "Cartas GoodPull" de la sección de la app y cambiar el texto del escáner a "Escáner ilimitado con Pro".

---

## 11. Lo que me tienes que mandar al final
Cuando lo tengas, escríbemelo y lo dejo puesto:
- [ ] **Dominio** (ej. `binder.goodpull.cl`)
- [ ] **Correo de soporte** (ej. `soporte@goodpull.cl`)
- [ ] **Titular legal:** nombre o razón social, RUT y dirección
- [ ] **Fecha de publicación** de los textos legales
- [ ] (Opcional) correo de privacidad distinto al de soporte

Lo demás son claves que pegas tú directamente en GitHub, Supabase y `app/.env`. No me las mandes por chat.
