# Seguridad · lista de lanzamiento

Lo que ya está resuelto en el código (con pruebas) y lo que **tú** debes configurar en cada panel antes de lanzar.

## Ya resuelto en el código (probado)

**Base de datos (`supabase/schema.sql`, 85 pruebas en `supabase/tests/`)**
- Row Level Security en todas las tablas: cada usuario solo ve y edita lo suyo; los anónimos no ven datos de usuarios.
- El usuario no puede crear, borrar ni cambiar el plan de su perfil. El plan lo cambia únicamente el aviso de pagos.
- Límites del plan gratis en el servidor (10 compras, 10 ventas y 3 escaneos de prueba en total; el escáner es de Pro): no se pueden saltar modificando la app ni reinstalándola. Al vencer Pro no se borra nada.
- Sugerencias y reportes (función `feedback`): se envían con la sesión del usuario (nunca con la service key), cada uno solo puede crear los suyos y no leer los de otros, máximo 5 por hora, texto limpio de caracteres de control y Telegram en texto plano (sin HTML).
- Catálogo, precios, dólar e historial: solo lectura. Solo el actualizador (service key) escribe.
- Notificaciones: el usuario solo lee y marca como leídas las suyas; no puede crearlas. Solo ve su propio celular registrado.
- Novedades de drops: solo las crea la función protegida con clave secreta.
- Reporte de errores de la app: el usuario solo puede *enviar* (no leer), sin datos personales, máximo 20 por hora; se borran a los 30 días.
- Límites en todos los campos (largo de textos, montos, fechas, idiomas, links solo https).
- Funciones internas (plan, alertas, resumen, nombres, destinatarios de notificaciones) no se pueden llamar desde la app.

**Funciones (`supabase/functions/`, 17 pruebas)**
- Pagos: solo aceptan avisos con la clave secreta (comparada en tiempo constante) y no confían en el aviso: consultan a RevenueCat el estado real antes de activar o quitar Pro.
- Avisos de drops: clave secreta obligatoria (mínimo 24 caracteres), no repite un mismo drop, respeta el máximo semanal, descarta links que no sean https, en iPhone nunca envía links de compra.
- Alertas de precio: solo las puede enviar el actualizador (service key). Los celulares desinstalados se borran solos.

**Actualizador (`updater/`)**
- Solo guarda links https de tcgplayer.com y tcgmatch.cl.
- Rechaza precios y dólar fuera de rango, para no dañar las valorizaciones con datos malos.
- Si TCGCSV falla, usa el respaldo (pokemontcg.io) y te avisa por Telegram; si todo falla, la app sigue con los precios del día anterior.

**App (`app/`)**
- Política de seguridad de contenido (CSP): solo carga código propio, datos de tu Supabase y del catálogo, e imágenes de TCGplayer.
- Pro se compra solo dentro de la app (Apple / Google). No hay links de compra externos.
- Acceso con código de 6 dígitos (sin links que se puedan interceptar), contraseñas de 8+ caracteres, CAPTCHA opcional.
- Reporte de errores sin correos, links ni números largos (se limpian antes de enviar), máximo 5 por sesión.
- La compilación falla si falta la base de datos o si pusiste la service_role key en la app. El catálogo de la demo nunca se incluye en la app real.
- Descarga de datos protegida contra fórmulas maliciosas de Excel. Tipografías incluidas (sin Google Fonts).
- Proyectos nativos: permisos con explicación en español, archivo de privacidad de Apple (sin rastreo), solo iPhone, cifrado estándar declarado.

## Debes configurarlo tú (paneles)

### Supabase → Authentication
- [ ] "Confirm email" y "Secure email change" activados.
- [ ] Plantillas de correo con el código `{{ .Token }}` (ver `LANZAMIENTO.md`, paso 1).
- [ ] Contraseñas: mínimo 8, letras y números. Con plan Pro: activar "Leaked password protection".
- [ ] **SMTP propio (Resend)**: obligatorio para lanzar.
- [ ] Attack Protection: revisar límites de intentos y (opcional) CAPTCHA con Cloudflare Turnstile.

### Supabase → Proyecto
- [ ] Después de correr `schema.sql`: **Advisors → Security Advisor** con 0 errores.
- [ ] Plan **Pro** para usuarios reales (respaldos diarios).
- [ ] Contraseña de la base de datos en un gestor de contraseñas.

### Claves y secretos (nunca en el código, en capturas ni por chat)
- [ ] **service_role key**: solo en GitHub Secrets y en Supabase. Nunca en la app.
- [ ] **REVENUECAT_WEBHOOK_SECRET** y **DROP_WEBHOOK_SECRET**: aleatorias y largas (`openssl rand -hex 32`). La de drops también va en la web de sobres, como variable de entorno.
- [ ] **FCM_SERVICE_ACCOUNT** (JSON de Firebase): solo como secreto de Supabase. No subir el archivo a GitHub.
- [ ] **Keystore de Android** y su contraseña: guardarlos en un lugar seguro (sin ellos no puedes actualizar la app).
- [ ] `.env` nunca se sube a GitHub (ya está en `.gitignore`). Repositorio **privado**.
- [ ] Si una clave se filtra: regenerarla en el panel correspondiente y actualizarla en GitHub y Supabase.

### Tus cuentas de administrador (el mayor riesgo real)
- [ ] Verificación en dos pasos en: Supabase, GitHub, Apple Developer, Google Play Console, RevenueCat, Firebase, Cloudflare, Resend, Telegram, el correo del dominio y el registrador del dominio.
- [ ] Correo de administración distinto del personal.

### GitHub
- [ ] Repositorio privado. Dependabot alerts y security updates activados.

## Privacidad y ley chilena (Ley 21.719, vigente desde el 1 de diciembre de 2026)
- [ ] Completar `goodpull.config.json` (titular, RUT, dirección, correo, fecha). Las páginas se actualizan solas.
- [ ] Revisar términos y privacidad con un abogado antes de lanzar.
- [ ] Responder solicitudes de datos en máximo 30 días (desde el correo de soporte).
- [ ] Derechos ya cubiertos en la app: acceso y portabilidad ("Descargar mis datos"), rectificación (editar), eliminación ("Eliminar mi cuenta" y página web) y oposición (apagar notificaciones).
- [ ] Si hay una filtración de datos: avisar a la Agencia de Protección de Datos sin demora, y a los afectados cuando corresponda.
