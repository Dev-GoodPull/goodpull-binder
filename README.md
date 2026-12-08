# GoodPull Binder

App móvil (iPhone y Android) para registrar tu colección de cartas TCG: todas las colecciones con cada versión de carta, lo que tienes, lo que te falta, cuánto vale en pesos, compras, ventas, sellados, escáner, alertas de precio y avisos de drops GoodPull.

- **Para lanzar:** sigue `LANZAMIENTO.md` paso a paso.
- **Textos y respuestas para las tiendas:** `TIENDAS.md`.
- **Seguridad y lo que debes configurar en cada panel:** `SECURITY.md`.
- **Tus datos de negocio** (dominio, correo, titular, límites, precios): `goodpull.config.json` (único archivo).

## Qué hay en esta carpeta

| Carpeta | Qué es |
|---|---|
| `app/` | La app (React + Capacitor). `ios/` y `android/` son los proyectos para Xcode y Android Studio |
| `app/legal-src/` | Textos legales, soporte y eliminación de cuenta (se llenan solos con `goodpull.config.json`) |
| `supabase/schema.sql` | Base de datos completa con su seguridad (se puede volver a correr sin perder datos) |
| `supabase/functions/` | Aviso de pagos (RevenueCat), alertas de precio push, avisos de drops y sugerencias por Telegram |
| `updater/` | Tarea diaria: precios, catálogo como archivos, alertas y tu resumen por Telegram |
| `.github/workflows/` | Las tareas automáticas (precios cada día, nombres en español cada semana) |
| `supabase/tests/`, `app/tests/` | Pruebas automáticas |

## Cómo funciona

```
TCGplayer (vía TCGCSV) ─┐                         ┌─► catálogo como archivos (Supabase Storage o Cloudflare)
pokemontcg.io (respaldo)├─► tarea diaria (GitHub) ─┼─► precios e historial en la base de datos
TCGMatch (Chile)        │                         ├─► alertas de precio ─► notificación push (Firebase)
TCGdex (español, símbolos ┘                         └─► resumen para ti por Telegram
  y fotos de respaldo)

App (celular) ── lee el catálogo desde los archivos (y lo guarda en el celular para usarlo sin señal)
              └─ guarda la colección de cada usuario en Supabase (cada uno ve solo lo suyo)

Web de sobres ── al abrir un drop ─► función drop-announce ─► "Novedades" + notificación (solo a quien lo activó)
Apple / Google ─► RevenueCat ─► función revenuecat-webhook ─► activa o quita Pro
Cuenta → Ayuda ─► función feedback ─► tabla feedback + mensaje a tu Telegram
```

La base de datos solo atiende los datos de cada usuario; el catálogo (cartas y precios) se descarga como archivos. Así la app es rápida, funciona sin señal y la base de datos aguanta muchos más usuarios con el mismo plan.

## Planes

| | Gratis | Pro |
|---|---|---|
| Todas las colecciones (inglés, español, japonés), progreso, valor, deseos | ✓ | ✓ |
| Compartir tu binder como imagen | ✓ | ✓ |
| Compras y ventas registradas | 10 c/u | Ilimitadas |
| Escáner de cartas (lee nombre y número; contado en el servidor) | 3 de prueba en total | Ilimitado |
| Importar desde CSV | Vista previa | ✓ |
| Modo Master, ganancia por compra/venta, alertas de precio, historial | — | ✓ |

Precio: $2.990 al mes o $24.990 al año (7 días gratis en el anual). Se compra solo dentro de la app (Apple / Google).
Para cambiar los límites: `goodpull.config.json` **y** Supabase → Table Editor → `app_settings`. Si alguien deja de ser Pro no se borra nada: solo no puede agregar más sobre el límite.

## Secciones de la app (v0.2)
- **Inicio:** valor, lo vendido este mes, recordatorios (productos abiertos con cartas por registrar, sellados por decidir).
- **Colecciones:** cada set con su símbolo y barra de progreso. Dentro: valores en una franja, filtros deslizables (Ver: Todas · Tengo · Me faltan, se recuerda), compartir, y "¡SET COMPLETO!" al completarlo.
- **Mi colección:** Cartas (ordenadas por valor, nombre, set o fecha; filtro Repetidas), Sellados (pagaste / vale hoy / ganancia, Abrir y Vender), Vitrina y Deseos.
- **Vitrina (vendo / cambio):** cartas en venta o cambio (`collection_items.showcase_qty` y `showcase_price_clp`), con atajo para las repetidas, ajuste general de precios (porcentaje y redondeo, en `profiles`), contacto opcional y "Vendí" que registra la venta. El PDF (con la sección Busco = deseos) se arma en el teléfono con jsPDF y lleva el pie de GoodPull Binder y un QR a `social.downloadUrl`. Gratis: 10 cartas con precio de referencia (límite `free_showcase` en el servidor); Pro: ilimitada, precios propios y contacto.
- **Movimientos:** Compras guiadas en 3 pasos (datos → productos con foto → abrir ahora / guardar sellado / decidir después, con división de cantidades) y Ventas (una o varias cosas, precio por ítem o total del lote, resumen final).
- **Abrir un producto:** lista rápida del set para tocar carta por carta (con Deshacer) y, al terminar, la tarjeta "¡GOOD PULL!" con la mejor carta, que se guarda en el producto y se comparte como historia de Instagram (1080×1920, con @goodpull.cl).
- **Cuenta:** bloques plegables (Plan, Notificaciones, Precios e idioma, Tus datos), Síguenos (Instagram y web: en iPhone binder.goodpull.cl, en Android goodpull.cl) y Sugerencias / Reportar problema.

## Productos sellados
- Un sellado es un registro de `collection_items` con `sealed_status`: `sellado`, `pendiente` (decidir después) o `abierto`.
- Al abrir: deja de sumar valor (lo pagado sigue en "invertido"), queda `cards_pending` hasta que tocas "Terminé", y guarda la mejor carta en `hit_product_id` / `hit_sub_type`.
- Productos que no están en el catálogo: `custom_name` (sin `product_id`); valen lo que pagaste o tu precio propio.

## Cómo se cuentan las cartas y versiones
- **Colección** = un grupo de TCGplayer (expansión, set especial, subcolección como Trainer Gallery, o promos), ordenados por serie y con las subcolecciones debajo de su expansión.
- **Carta** = número + nombre base dentro de la colección. Las versiones que TCGplayer vende aparte (Poké Ball, Master Ball, patrón de Energía, sellos…) se agrupan bajo la misma carta.
- **Versión** = cada producto × cada impresión (Normal, Reverse Holo, Holo, 1st Edition…). En modo Master cada versión es una casilla.
- La misma regla está en `app/src/lib/catalog.js` (cardKey) y en `supabase/schema.sql` (card_key).

## Cómo se calculan los valores
- **Precio de cada carta:** precio de mercado de TCGplayer (USD) de la versión que tienes × dólar observado del día.
- **Precio Chile:** si hay precio TCGMatch, se usa el del idioma de tu copia (EN, ES, JP, PT). Si no hay, TCGplayer convertido a pesos.
- **Precio propio:** si escribes uno en una carta, manda sobre los demás.
- **Invertido:** compras registradas + lo pagado por cartas y sellados sueltos. **Ganancia** = valor actual + ventas netas − invertido.

## Nombres en español
Vienen de [TCGdex](https://github.com/tcgdex/cards-database) (nombres oficiales) y se cruzan exacto por el número de TCGplayer. Se actualizan solos cada lunes (`.github/workflows/es-names.yml`). Si una carta no tiene traducción oficial, se muestra en inglés.

## Precios Chile (TCGMatch)
TCGMatch no tiene API pública; la app importa sus precios desde un archivo (CSV o JSON) o una URL que ellos entreguen:
```
set;number;idioma;min;mercado;max;url
ME02: Phantasmal Flames;125/094;Español;200000;242500;500000;https://tcgmatch.cl/producto/...
```
Manual: `cd updater && SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run tcgmatch -- archivo.csv`.
Diario: guarda la URL en el secreto `TCGMATCH_FEED` de GitHub.

## Probar en tu computador
```bash
cd app && npm install
npm run dev     # sin configurar nada abre en modo demo (catálogo real, datos solo en tu navegador)
```

## Pruebas automáticas
```bash
cd app && npm test                                   # 16 pruebas de la app en un navegador (modo demo)
DATABASE_URL=postgres://... bash supabase/tests/run.sh   # 85 pruebas de seguridad (en un Postgres LOCAL desechable)
bash supabase/tests/functions/run.sh                 # 17 pruebas de las funciones (necesita Deno)
```

## Fuentes de datos
- Catálogo y precios EE.UU.: [TCGCSV](https://tcgcsv.com) (datos públicos de TCGplayer; categoría 3 = inglés, 85 = japonés). Respaldo: [pokemontcg.io](https://pokemontcg.io).
- Precios Chile: [TCGMatch](https://tcgmatch.cl). Dólar: [mindicador.cl](https://mindicador.cl) (Banco Central), respaldo open.er-api.com.
- Nombres en español: [TCGdex](https://tcgdex.dev).
