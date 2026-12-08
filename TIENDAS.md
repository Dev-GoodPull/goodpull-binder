# GoodPull Binder · Textos y respuestas para App Store y Google Play

Todo listo para copiar y pegar. Reglas que se respetan en estos textos (para evitar rechazos):
- La palabra **"Pokémon" no va** en el nombre, subtítulo, palabras clave ni ícono (marca de terceros). Se habla de "cartas TCG" y "coleccionables".
- No se menciona la compra de sobres ni drops con premio: la app no vende nada fuera de la suscripción Pro.
- Se aclara que es una app independiente.

---

## App Store (App Store Connect)

**Nombre (30):** `GoodPull Binder`
**Subtítulo (30):** `Tu colección TCG y su valor`
**Categoría:** Utilidades · secundaria: Referencia
**URL de soporte:** `https://<tu-sitio>/soporte.html`
**URL de privacidad:** `https://<tu-sitio>/privacidad.html`
**Copyright:** `2026 <titular>`

**Texto promocional (170):**
```
Marca tus cartas, ve lo que te falta en cada set y conoce cuánto vale tu colección en pesos, con precios actualizados cada día.
```

**Palabras clave (100, separadas por comas, sin espacios):**
```
cartas,tcg,coleccion,binder,coleccionables,precio,valor,escaner,set,master,sellados,deseos
```

**Descripción:**
```
GoodPull Binder es la forma más simple de llevar tu colección de cartas TCG.

• TODAS LAS COLECCIONES: cada expansión, set especial y subcolección, con cada versión de carta por separado (Normal, Reverse, Holo, patrones especiales y más).
• EN ESPAÑOL: nombres oficiales en español e inglés; también colecciones japonesas.
• LO QUE TIENES Y LO QUE TE FALTA: tus cartas a color, las que faltan en blanco y negro, y tu progreso set por set.
• CUÁNTO VALE TU COLECCIÓN: valor en pesos chilenos con precios de mercado actualizados cada día.
• COMPRAS GUIADAS: elige el producto con su foto, decide si lo abres o lo guardas sellado y marca las cartas que salieron.
• ¡GOOD PULL!: guarda la mejor carta de cada sobre o caja y compártela como historia.
• SELLADOS Y VENTAS: cuánto pagaste, cuánto vale hoy y cuánto ganaste; vende cartas sueltas o en lote.
• MI COLECCIÓN: todas tus cartas ordenadas por valor, tus repetidas y tu lista de deseos.
• VITRINA: elige las cartas que vendes o cambias, ponles precio y compártelas en un PDF junto con las que buscas.
• COMPARTE TU BINDER: crea una imagen de tu colección para tus redes.
• FUNCIONA SIN SEÑAL: revisa tu colección en una feria o tienda aunque no tengas internet.

GOODPULL BINDER PRO
• Escáner de cartas: apunta la cámara y lee el nombre y el número (3 escaneos de prueba en el plan gratis)
• Vitrina ilimitada con tus propios precios, ajuste general y tu contacto en el PDF
• Compras y ventas ilimitadas
• Modo Master: cada versión como una casilla aparte
• Ganancia por compra y por venta
• Importa tu colección desde CSV (Collectr, TCGplayer, Excel)
• Alertas cuando una carta de tus deseos llega a tu precio
• Gráfico de tu colección e historial de precios

Pro es una suscripción mensual o anual (el plan anual incluye 7 días de prueba gratis). Se renueva automáticamente salvo que la canceles al menos 24 horas antes del fin del periodo en los ajustes de tu cuenta de App Store.

Términos de uso: https://<tu-sitio>/terminos.html
Privacidad: https://<tu-sitio>/privacidad.html

GoodPull Binder es una app independiente. No está afiliada, patrocinada ni aprobada por The Pokémon Company, Nintendo, Creatures, GAME FREAK ni TCGplayer. Los precios son referencias informativas.
```

**Capturas (obligatorias):** iPhone 6,9" (1320 × 2868), entre 3 y 10. Sugeridas, en este orden:
1. Inicio con el valor de la colección
2. Colecciones por serie (Mega Evolution, Scarlet & Violet…)
3. Un set con cartas a color y en blanco y negro
4. Modo Master con versiones (Pro)
5. Escáner leyendo el número
6. Pantalla Pro

Se sacan en el simulador de Xcode (iPhone 16 Pro Max): *File → Save Screen* o ⌘S.

### Clasificación por edad
Responde **"Ninguno / No"** a todo (sin violencia, sin contenido sexual, sin apuestas, sin compras de azar, sin chat entre usuarios, sin contenido generado por usuarios visible para otros). Resultado esperado: **4+**.
- ¿Navegador web sin restricciones? **No**
- ¿Concursos? **No**

### Privacidad de la app ("etiquetas de privacidad")
- **¿Rastreo?** No (no se comparten datos con terceros para publicidad).
- **Datos recopilados, todos "vinculados al usuario" y solo para "Funcionalidad de la app":**
  - Información de contacto → **Correo electrónico**
  - Contenido del usuario → **Otro contenido del usuario** (colección, compras, ventas, notas, sugerencias y reportes que envías)
  - Contenido del usuario → **Asistencia al cliente** (sugerencias y reportes de problemas de Cuenta → Ayuda)
  - Compras → **Historial de compras** (estado de la suscripción)
  - Identificadores → **ID del dispositivo** (para enviar notificaciones)
  - Diagnóstico → **Datos de fallos** (mensajes técnicos de error)
- **No se recopilan:** ubicación, contactos, fotos (el escáner trabaja en el celular), datos de salud, historial de navegación.

### Información para la revisión de Apple (App Review Information)
**Cuenta de prueba:** crea un usuario de prueba en la app y hazlo Pro en Supabase → SQL Editor:
```sql
select public.set_plan((select id from auth.users where email = 'revision@tu-dominio.cl'), 'pro', null);
```
**Notas para el revisor (copiar):**
```
GoodPull Binder helps collectors track their trading card collection and its market value.

- Demo account (Pro enabled): [correo] / [contraseña]. You can also browse without an account ("Explorar sin cuenta").
- Scanner: point the camera at the card number printed at the bottom (e.g. "025/131"). Without a physical card, type the number manually in the scanner screen ("025/131").
- Subscriptions are sold only through In-App Purchase. The app has no external purchase links.
- Notifications are optional: price alerts for the user's wishlist, and (only if the user turns it on, off by default) informational news about GoodPull drops. Tapping a notification opens the in-app News screen.
- Card names and images are shown only to identify the user's own collection. The app is independent and states it is not affiliated with The Pokémon Company, Nintendo or TCGplayer (Account screen and Terms).
- Account deletion: Account > Eliminar mi cuenta.
```

---

## Google Play (Play Console)

**Nombre (30):** `GoodPull Binder`
**Descripción breve (80):** `Tu colección de cartas TCG: lo que tienes, lo que te falta y cuánto vale.`
**Descripción completa:** la misma de App Store (cambia "App Store" por "Google Play" en el párrafo de la suscripción).
**Categoría:** Herramientas · **Etiquetas:** Coleccionismo, Organización
**Correo de contacto:** tu correo de soporte · **Sitio web:** tu sitio
**Política de privacidad:** `https://<tu-sitio>/privacidad.html`
**Gráficos:** ícono 512 × 512 (`app/public/icons/icon-512.png`), imagen destacada 1024 × 500, capturas de teléfono (mínimo 2).

### Contenido de la app
- **Anuncios:** No contiene anuncios.
- **Acceso a la app:** se puede usar sin cuenta; para funciones con cuenta, entrega la cuenta de prueba (igual que en Apple).
- **Clasificación de contenido (IARC):** categoría *Utilidad, productividad, comunicación u otro*; responde **No** a todo → resultado esperado: *Todos / PEGI 3*.
- **Público objetivo:** 13 a 15, 16 a 17 y 18 o más (no incluir menores de 13).
- **Eliminación de cuentas:** sí, dentro de la app + URL `https://<tu-sitio>/eliminar-cuenta.html`.
- **Aplicación gubernamental / financiera / salud:** No.

### Seguridad de los datos (Data safety)
- ¿Recopila o comparte datos? **Sí recopila, no comparte** (los proveedores que procesan datos por encargo no cuentan como "compartir").
- ¿Cifrados en tránsito? **Sí** · ¿El usuario puede pedir que se borren? **Sí**
- Datos recopilados (todos *obligatorios para la funcionalidad*, no opcionales salvo los indicados):
  - Información personal → **Dirección de correo electrónico** (administración de la cuenta)
  - Información financiera → **Historial de compras** (estado de la suscripción)
  - Actividad en la app → **Otro contenido generado por el usuario** (colección, compras, ventas, sugerencias y reportes; las sugerencias son *opcionales*)
  - Información y rendimiento de la app → **Registros de fallos** (análisis / corregir errores)
  - Identificadores del dispositivo → **ID del dispositivo** (notificaciones; *opcional*)

### Prueba cerrada (cuenta personal nueva)
Google exige **12 testers activos durante 14 días seguidos** antes de pedir acceso a producción. Crea una lista de correos (Gmail) de amigos o de tu comunidad, comparte el link de la prueba y pídeles que la usen algunos días.
