import { test, expect } from '@playwright/test';

// Captura errores y violaciones de la política de seguridad (CSP) en cada prueba
test.beforeEach(async ({ page }, info) => {
  info.problems = [];
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', e => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI));
  });
  page.on('pageerror', e => info.problems.push('pageerror: ' + e.message));
  // Solo violaciones de seguridad y fallas de carga (el lector de números escribe mensajes técnicos que no son errores)
  page.on('console', m => { if (m.type() === 'error' && /^CSP |Refused to/.test(m.text())) info.problems.push('console: ' + m.text()); });
  // Fallas de carga de archivos propios (las fotos de TCGplayer pueden no estar disponibles: la app dibuja la carta)
  page.on('requestfailed', r => { if (!info.offlineTest && r.url().startsWith('http://localhost')) info.problems.push('requestfailed: ' + r.url()); });
  page.on('response', r => { if (r.url().startsWith('http://localhost') && r.status() >= 400) info.problems.push(`HTTP ${r.status()}: ${r.url()}`); });
});
test.afterEach(async ({}, info) => {
  expect(info.problems, 'errores o violaciones de CSP en la página').toEqual([]);
});

// Salta la bienvenida (salvo en la prueba de bienvenida)
const skipWelcome = page => page.addInitScript(() => { try { localStorage.setItem('gp-onboarded', '1'); } catch {} });

test('la bienvenida aparece una sola vez y guarda el idioma', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: /en qué idioma coleccionas/i })).toBeVisible();
  // Paso 1 de 3: así funciona + idioma
  await expect(page.getByRole('list', { name: 'Así funciona' })).toBeVisible();
  await page.getByRole('radio', { name: /Español/ }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  // Paso 3: notificaciones. Las novedades de drops vienen apagadas (solo si el usuario las activa)
  await expect(page.getByRole('switch', { name: /Novedades de drops/ })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: /Alertas de precio/ })).toBeChecked();
  await expect(page.locator('.switch-row').first()).toContainText('Activado');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.hero-value')).toContainText('$');
  await page.reload();
  await expect(page.locator('.hero-value')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('binder-lang'))).toBe('ES');
});

test('agregar una carta con el + la marca como tuya', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/set/24722');
  await expect(page.locator('.pocket.have').first()).toBeVisible(); // terminó de cargar tu colección
  const pocket = page.locator('.pocket:not(.have)').first();
  const name = await pocket.locator('.pocket-name').innerText();
  await pocket.locator('.plus').click();
  await expect(page.locator('.toast')).toContainText(name.trim());
  await expect(page.locator('.pocket.have').first()).toBeVisible();
});

test('tocar + tres veces seguidas suma 3 al tiro y se guarda', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/set/24722');
  await expect(page.locator('.pocket.have').first()).toBeVisible();
  const name = await page.locator('.pocket:not(.have)').first().locator('.pocket-name').innerText();
  const pocket = page.locator('.pocket').filter({ hasText: name.trim() }).first();
  for (let i = 0; i < 3; i++) await pocket.locator('.plus').click();
  await expect(pocket.locator('.qty')).toHaveText('×3');
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.locator('.pocket').filter({ hasText: name.trim() }).first().locator('.qty')).toHaveText('×3');
});

test('vender una carta la saca de la colección y aparece en Ventas', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/set/23821');
  await page.locator('.pocket.have').first().click();
  await page.locator('.copy-row').first().click();
  await page.getByRole('button', { name: 'Vender' }).click();
  await page.locator('input[id^="sp-"]').fill('7000');
  await page.getByRole('button', { name: 'Confirmar venta' }).click();
  await expect(page.locator('.toast')).toContainText('Venta registrada');
  await page.keyboard.press('Escape');
  await page.goto('./#/compras?ver=ventas');
  await expect(page.locator('.purchase-list')).toContainText('$7.000');
});

test('el modo Master pide Pro en el plan gratis', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/set/23821');
  await page.getByRole('button', { name: /Master · Pro/ }).click();
  await expect(page.getByRole('dialog')).toContainText(/Hazte/);
  await page.getByRole('button', { name: /Activar Pro \(demo\)/ }).click();
  await page.getByRole('button', { name: 'Master', exact: true }).click();
  await expect(page.locator('.face-tag').first()).toBeVisible();
});

test('están todas las colecciones, ordenadas por serie', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/sets');
  for (const serie of ['Mega Evolution', 'Scarlet & Violet', 'Sword & Shield', 'Sun & Moon', 'XY', 'Clásicas (WotC)']) {
    await expect(page.getByRole('heading', { name: serie, exact: false }).first()).toBeVisible();
  }
  for (const set of ['Prismatic Evolutions', 'Ascended Heroes', 'Phantasmal Flames', 'Surging Sparks', 'Evolving Skies', 'Base Set']) {
    await expect(page.locator('.set-list').filter({ hasText: set }).first()).toBeVisible();
  }
  await expect(page.locator('.set-list li.is-subset').first()).toBeVisible();
});

test('Prismatic: 180 cartas y en Master cada versión por separado', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/set/23821');
  await expect(page.locator('.pocket')).toHaveCount(180);
  await page.getByRole('button', { name: /Master · Pro/ }).click();
  await page.getByRole('button', { name: /Activar Pro \(demo\)/ }).click();
  await page.getByRole('button', { name: 'Master', exact: true }).click();
  await expect(page.locator('.pocket')).toHaveCount(447);
  const tags = (await page.locator('.face-tag').allTextContents()).map(t => t.trim().toLowerCase());
  for (const t of ['normal', 'reverse', 'poké ball', 'master ball', 'holo']) expect(tags).toContain(t);
});

test('en español se ven los nombres oficiales en español', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('gp-onboarded', '1'); localStorage.setItem('binder-lang', 'ES'); } catch {} });
  await page.goto('./#/set/23821');
  await expect(page.getByRole('heading', { name: 'Evoluciones Prismáticas' })).toBeVisible();
  await expect(page.locator('.pocket-name').filter({ hasText: 'Nerina' }).first()).toBeVisible();
  await page.goto('./#/sets');
  await page.getByPlaceholder(/Buscar/).fill('Evoluciones');
  await expect(page.locator('.set-list').filter({ hasText: 'Evoluciones Prismáticas' }).first()).toBeVisible();
});

test('explorar sin cuenta: se puede mirar, y para guardar pide cuenta', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('gp-onboarded', '1'); localStorage.setItem('goodpull-demo-signed-out', '1'); } catch {} });
  await page.goto('./');
  await page.getByRole('button', { name: 'Explorar sin cuenta' }).click();
  await page.goto('./#/set/24722');
  await expect(page.locator('.pocket')).not.toHaveCount(0);
  await page.locator('.pocket .plus').first().click();
  await expect(page.getByRole('dialog', { name: 'Crea tu cuenta' })).toBeVisible();
});

test('crear cuenta pide el código del correo (Supabase manda 6 a 10 dígitos)', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('gp-onboarded', '1'); localStorage.setItem('goodpull-demo-signed-out', '1'); } catch {} });
  await page.goto('./');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await page.locator('#lg-email').fill('nuevo@correo.cl');
  await page.locator('#lg-pass').fill('clave1234');
  await page.locator('#lg-accept').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).first().click();
  await expect(page.locator('#lg-code')).toBeVisible();
  await page.locator('#lg-code').fill('12345678');
  await page.getByRole('button', { name: 'Confirmar código' }).click();
  await expect(page.locator('.hero-value')).toBeVisible();
});

test('novedades: la campana muestra alertas y drops', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./');
  await expect(page.locator('.bell-count')).toHaveText('2');
  await page.locator('.bell').click();
  await expect(page.locator('.news')).toHaveCount(2);
  await expect(page.locator('.news.drop a')).toHaveCount(0); // sin link de compra (regla de Apple)
  await page.goto('./');
  await expect(page.locator('.bell-count')).toHaveCount(0);
});

test('plan gratis: ganancias e importar CSV son Pro (con vista previa gratis)', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/compras');
  await expect(page.locator('.pro-teaser')).toBeVisible();
  await page.goto('./#/cuenta');
  await page.locator('.block summary').filter({ hasText: 'Tus datos' }).click();
  await page.getByRole('button', { name: /Importar desde CSV/ }).click();
  const csv = 'Quantity,Name,Set,Card Number,Printing,Condition,Language,Product ID\n2,Umbreon ex - 161/131,SV: Prismatic Evolutions,161/131,Holofoil,Near Mint,English,\n1,Pikachu,151,025/165,Normal,Near Mint,English,\n1,Carta Inventada,Set X,999/999,Normal,NM,English,';
  await page.locator('#csv-file').setInputFiles({ name: 'coleccion.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('.import-summary')).toContainText('2 de 3 filas reconocidas');
  await page.getByRole('button', { name: 'Guardar con Pro' }).click();
  await expect(page.getByRole('dialog', { name: /Pro/ }).last()).toContainText(/importada/);
});

test('sin señal: los cambios se guardan y se sincronizan al volver', async ({ page, context }) => {
  await skipWelcome(page);
  await page.goto('./#/set/24722');
  const pocket = page.locator('.pocket:not(.have)').first();
  await expect(pocket).toBeVisible();
  await expect(page.locator('.pocket.have').first()).toBeVisible(); // terminó de cargar tu colección
  test.info().offlineTest = true; // sin señal, las descargas fallan a propósito
  await context.setOffline(true);
  await pocket.locator('.plus').click();
  await expect(page.locator('.offline-banner')).toContainText('1 cambio');
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('.offline-banner')).toHaveCount(0);
  await expect(page.locator('.toast')).toContainText(/sin señal ya se guardaron/);
  // sin señal, el navegador no pudo cargar algunas tipografías: es esperado en esta prueba
  test.info().problems = test.info().problems.filter(p => !p.startsWith('requestfailed'));
});

test('el escáner encuentra una carta escribiendo el número', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/sets');
  await page.getByRole('button', { name: /Escanear/ }).first().click();
  await page.locator('#scan-manual').fill('025/128');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.locator('.scan-pick')).toContainText('Pikachu');
});

test('el escáner lee el número desde una foto', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/sets');
  await page.getByRole('button', { name: /Escanear/ }).first().click();
  await page.locator('#scan-photo').setInputFiles('tests/fixtures/carta-004-128.jpg');
  await expect(page.locator('.scan-num')).toHaveText('004/128', { timeout: 30_000 });
});

test('descargar mis datos entrega un CSV', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/cuenta');
  await page.locator('.block summary').filter({ hasText: 'Tus datos' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar mis datos' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.csv$/);
});

test('las páginas legales existen', async ({ page }) => {
  for (const p of ['legal/terminos.html', 'legal/privacidad.html']) {
    const r = await page.goto('./' + p);
    expect(r.status()).toBe(200);
    await expect(page.locator('h1')).toBeVisible();
  }
});

test('la animación del logo aparece al abrir y se salta con un toque', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('gp-onboarded', '1'); localStorage.setItem('gp-force-splash', '1'); } catch {} });
  await page.goto('./');
  await expect(page.getByTestId('splash')).toBeVisible();
  await page.getByTestId('splash').click();
  await expect(page.getByTestId('splash')).toHaveCount(0);
  await expect(page.locator('.hero-value')).toBeVisible();
});

test('navegación nueva: Mi colección con cartas por valor, repetidas, sellados y deseos', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./');
  const tabs = await page.locator('.tabbar .tab span').allTextContents();
  expect(tabs).toEqual(['Inicio', 'Colecciones', 'Mi colección', 'Movimientos', 'Cuenta']);
  await page.getByRole('link', { name: 'Mi colección' }).click();
  await expect(page.locator('.result-list li').first()).toBeVisible();
  // ordenadas por valor: la primera vale más que la segunda
  const vals = (await page.locator('.result-list .result-price .mono').allTextContents()).slice(0, 2).map(t => Number(t.replace(/\D/g, '')));
  expect(vals[0]).toBeGreaterThanOrEqual(vals[1]);
  await page.getByRole('button', { name: 'Repetidas' }).click();
  await expect(page.locator('.qty-chip.hot').first()).toContainText('rep.');
  await page.getByRole('button', { name: 'Sellados' }).click();
  await expect(page.locator('.value-strip')).toContainText('Pagaste');
  await page.getByRole('button', { name: /Deseos/ }).click();
  await expect(page.locator('.result-list')).toBeVisible();
  // el link antiguo /deseos lleva a la pestaña nueva
  await page.goto('./#/deseos');
  await expect(page).toHaveURL(/tab=deseos/);
});

test('el set recuerda "Ver: Me faltan" y muestra símbolo, valores en una franja y barra en cada set', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/set/23821');
  await expect(page.locator('.value-strip')).toContainText('Falta');
  await expect(page.locator('.hint-card')).toBeVisible();
  await page.getByRole('button', { name: 'Me faltan' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Me faltan' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.pocket.have')).toHaveCount(0);
  await page.getByRole('button', { name: 'Entendido' }).click();
  await page.reload();
  await expect(page.locator('.hint-card')).toHaveCount(0);
  await page.goto('./#/sets');
  const row = page.locator('.set-list li:not(.is-subset) .set-row').filter({ hasText: 'Surging Sparks' }).first();
  await expect(row.locator('.set-symbol')).toBeVisible();
  await expect(row.locator('.progress')).toBeVisible(); // barra aunque no tengas cartas de ese set
});

test('compra guiada: 3 ETB, abro 1 y guardo 2, registro cartas y guardo mi Good Pull', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/compras');
  await page.getByRole('button', { name: '+ Nueva compra' }).click();
  await page.locator('#pu-total').fill('194970');
  await page.locator('#pu-store').fill('Tienda de prueba');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.locator('#pu-search').fill('Prismatic Evolutions Elite Trainer Box');
  await page.locator('.found-list .result').first().click();
  await page.getByRole('button', { name: 'Uno más' }).click();
  await page.getByRole('button', { name: 'Uno más' }).click();
  await page.locator('#pl-0').fill('64990');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Abrir ahora: uno más' }).click();
  await page.getByRole('button', { name: 'Guardar compra' }).click();
  // Lista rápida del set para registrar lo que salió
  await expect(page).toHaveURL(/#\/abrir\//);
  await expect(page.locator('.fast-row').first()).toBeVisible();
  await page.locator('.fast-row').nth(0).click();
  await page.locator('.fast-row').nth(5).click();
  await page.locator('.fast-row').nth(9).click();
  await expect(page.locator('.open-head')).toContainText('3 cartas registradas');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.locator('.open-head')).toContainText('2 cartas registradas');
  await page.getByRole('button', { name: 'Terminé' }).click();
  await expect(page.locator('.hit-title')).toHaveText('¡GOOD PULL!');
  await page.getByRole('button', { name: 'Guardar mi Good Pull' }).click();
  await expect(page.locator('.toast')).toContainText('Good pull');
  // En Sellados: 2 guardados y 1 abierto con su mejor carta
  await page.goto('./#/mi?tab=sellados');
  await expect(page.locator('.sealed-row').filter({ hasText: '2× ' }).filter({ hasText: 'Elite Trainer Box' })).toBeVisible();
  await expect(page.locator('.opened-row').filter({ hasText: 'Good pull' })).toBeVisible();
});

test('venta en lote: dos cartas con el total repartido y resumen con lo vendido', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/compras?ver=ventas');
  await page.getByRole('button', { name: '+ Nueva venta' }).click();
  await page.locator('.result.pickable').nth(1).click();
  await page.locator('.result.pickable').nth(2).click();
  await page.getByRole('button', { name: /Continuar con 2 ítems/ }).click();
  await page.getByRole('button', { name: 'Total del lote' }).click();
  await page.locator('#sl-total').fill('50000');
  await page.getByRole('button', { name: /Confirmar venta/ }).click();
  await expect(page.locator('.sale-done-big')).toContainText('$50.000');
  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(page.locator('.purchase-list .purchase')).toHaveCount(3);
});

test('escáner: Pro, con 3 escaneos de prueba en el plan gratis', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/sets');
  await expect(page.getByRole('button', { name: /Escanear/ }).first()).toBeVisible();
  await page.waitForFunction(() => !!localStorage.getItem('goodpull-demo-v5'));
  await page.waitForLoadState('networkidle'); // la demo terminó de guardar su estado inicial
  await page.waitForTimeout(600);
  await page.evaluate(() => { const k = 'goodpull-demo-v5'; const s = JSON.parse(localStorage.getItem(k)); s.scans = { trial: 3 }; localStorage.setItem(k, JSON.stringify(s)); });
  await page.reload();
  await page.waitForLoadState('networkidle'); // la app terminó de leer cuántos escaneos te quedan
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /Escanear/ }).first().click();
  await expect(page.getByRole('dialog').last()).toContainText(/escaneos de prueba/);
  await expect(page.locator('.scanner')).toHaveCount(0);
});

test('Cuenta: bloques plegables, Síguenos y enviar una sugerencia', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/cuenta');
  await expect(page.getByRole('switch', { name: /Alertas de precio/ })).toBeHidden();
  await page.locator('.block summary').filter({ hasText: 'Notificaciones' }).click();
  await expect(page.getByRole('switch', { name: /Alertas de precio/ })).toBeVisible();
  await expect(page.locator('.follow-link.ig')).toHaveAttribute('href', 'https://www.instagram.com/goodpull.cl/');
  await expect(page.locator('.follow-link').filter({ hasText: 'goodpull.cl' }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Enviar sugerencia' }).click();
  await page.locator('#fb-msg').fill('Me encantaría ver el precio de las cartas japonesas');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Gracias');
});

test('completar un set muestra "¡SET COMPLETO!" y se puede compartir como imagen', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/set/1455');
  await expect(page.locator('.pocket').first()).toBeVisible();
  await page.getByRole('button', { name: 'Me faltan' }).click();
  while (await page.locator('.pocket .plus').count()) {
    const before = await page.locator('.pocket').count();
    await page.locator('.pocket .plus').first().click();
    await expect(page.locator('.pocket')).toHaveCount(before - 1);
  }
  await expect(page.locator('.complete-sticker')).toContainText('¡SET COMPLETO!');
  await expect(page.locator('.complete-sticker.fresh')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.complete-sticker').getByRole('button', { name: /Compartir/ }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.png$/);
});

test('el Good Pull se comparte como historia de Instagram (imagen vertical)', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/mi?tab=sellados');
  await page.getByRole('button', { name: 'Abrir' }).first().click();
  await expect(page.locator('.fast-row').first()).toBeVisible();
  await page.locator('.fast-row').nth(2).click();
  await page.getByRole('button', { name: 'Terminé' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Compartir historia' }).click()]);
  const path = await dl.path();
  const size = await page.evaluate(async b64 => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, (await import('node:fs')).readFileSync(path).toString('base64'));
  expect(size).toEqual([1080, 1920]);
});

test('vitrina (plan gratis): repetidas de una vez, límite de 10 cartas y PDF con la marca', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/mi?tab=vitrina');
  await expect(page.locator('.empty')).toContainText('Tu vitrina está vacía');
  await page.getByRole('button', { name: '+ Agregar cartas' }).first().click();
  const dupes = page.getByRole('button', { name: /Agregar mis repetidas \((\d+)\)/ });
  const n = Number((await dupes.innerText()).match(/\((\d+)\)/)[1]);
  await dupes.click();
  await expect(page.locator('.showcase-row')).toHaveCount(Math.min(n, 10));
  // precio de referencia, editar es Pro
  await expect(page.locator('.price-lock').first()).toBeVisible();
  await page.locator('.price-lock').first().click();
  await expect(page.getByRole('dialog').last()).toContainText(/tus propios precios/i);
  await page.keyboard.press('Escape');
  // llenar hasta 10 y pedir una más → Pro
  await page.getByRole('button', { name: '+ Agregar cartas' }).first().click();
  const rows = page.locator('.sheet .result.pickable');
  const need = 11 - Math.min(n, 10);
  for (let i = 0; i < need; i++) await rows.nth(i).click();
  await page.getByRole('button', { name: /^Agregar \d+ a la vitrina/ }).click();
  await expect(page.getByRole('dialog').last()).toContainText(/10 cartas en la vitrina/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.showcase-row')).toHaveCount(10);
  // PDF
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar PDF' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^vitrina-goodpull-.*\.pdf$/);
  const buf = (await import('node:fs')).readFileSync(await dl.path());
  expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  expect(buf.length).toBeGreaterThan(20000);
  // PDF: el plan gratis tiene 2 al mes; el tercero pide Pro
  await expect(page.locator('main')).toContainText('PDF este mes: 1 de 2');
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar PDF' }).click()]);
  await expect(page.locator('main')).toContainText('PDF este mes: 2 de 2');
  await page.getByRole('button', { name: 'Exportar PDF' }).click();
  await expect(page.getByRole('dialog').last()).toContainText(/2 PDF de este mes/);
});

test('vitrina (Pro): precio propio, ajuste general, contacto y vender desde la vitrina', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/set/24722');
  await expect(page.locator('.pocket.have').first()).toBeVisible();
  await page.locator('.pocket.have').first().click();
  await page.getByRole('button', { name: '+ Poner en vitrina' }).first().click();
  await expect(page.locator('.toast')).toContainText('vitrina');
  await page.keyboard.press('Escape');
  await page.goto('./#/mi?tab=vitrina');
  await expect(page.locator('.showcase-row')).toHaveCount(1);
  await page.locator('.showcase-row .price-lock').first().click();
  await page.getByRole('button', { name: /Activar Pro \(demo\)/ }).click();
  // ajuste general 90 % con redondeo a $1.000
  await page.locator('.block summary').filter({ hasText: 'Precios' }).click();
  await page.getByRole('button', { name: '90%' }).first().click();
  await page.getByRole('button', { name: '$1.000' }).click();
  const ph = await page.locator('.showcase-row input[id^="scp-"]').getAttribute('placeholder');
  expect(Number(ph) % 1000).toBe(0);
  // precio propio
  await page.locator('.showcase-row input[id^="scp-"]').fill('12345');
  await page.locator('.showcase-row input[id^="scp-"]').press('Enter');
  await expect(page.locator('.toast')).toContainText('$12.345');
  await expect(page.locator('.value-strip')).toContainText('$12.345');
  // contacto
  await page.locator('.block summary').filter({ hasText: 'Tu contacto' }).click();
  await page.getByRole('button', { name: 'Editar contacto' }).click();
  await page.locator('#sc-alias').fill('Edu TCG');
  await page.locator('#sc-ig').fill('@goodpull.cl');
  await page.locator('#sc-wa').fill('+56 9 1234 5678');
  await page.getByRole('button', { name: 'Guardar contacto' }).click();
  await expect(page.locator('.toast')).toContainText('Contacto guardado');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar PDF' }).click()]);
  expect((await import('node:fs')).readFileSync(await dl.path()).subarray(0, 4).toString()).toBe('%PDF');
  // vender desde la vitrina: usa tu precio y sale de la lista
  await page.getByRole('button', { name: 'Vendí' }).click();
  await expect(page.locator('#sl-0')).toHaveValue('12345');
  await page.getByRole('button', { name: /Confirmar venta/ }).click();
  await expect(page.locator('.sale-done-big')).toContainText('$12.345');
  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(page.locator('.showcase-row')).toHaveCount(0);
});

test('buscar por código del set y número: "POR 098" encuentra Doublade de Perfect Order', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/sets');
  await page.locator('#set-search').fill('POR 098');
  await expect(page.locator('.result').first()).toContainText(/Doublade/i);
  await expect(page.locator('.result').first()).toContainText('098/088');
  await page.locator('#set-search').fill('doublade 098/088');
  await expect(page.locator('.result').first()).toContainText(/Perfect Order/);
});

test('vitrina: agregar repetidas de una vez, lo que pago en Busco (Pro) y PDF "solo busco"', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/mi?tab=vitrina');
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('goodpull-demo-v5')); s.plan = 'pro'; localStorage.setItem('goodpull-demo-v5', JSON.stringify(s)); });
  await page.reload();
  const dupes = page.getByRole('button', { name: /\+ Mis repetidas \((\d+)\)/ });
  const n = Number((await dupes.innerText()).match(/\((\d+)\)/)[1]);
  await dupes.click();
  await expect(page.locator('.showcase-row')).toHaveCount(n);
  await expect(page.locator('.value-strip')).toContainText(String(n));
  // Busco: precio que pago, editable en Pro
  const want = page.locator('.want-row input[id^="swp-"]').first();
  await expect(want).toBeVisible();
  await want.fill('4321');
  await want.press('Enter');
  await expect(page.locator('.want-row').first()).toContainText('TCGplayer');
  // PDF solo con lo que busco
  await page.getByRole('button', { name: 'Solo busco' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar PDF' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
});

test('vitrina: link público, imagen para Instagram y calculadora de cambio', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/mi?tab=vitrina');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /\+ Mis repetidas \((\d+)\)/ }).click();
  await expect(page.locator('.showcase-row').first()).toBeVisible();
  // link público
  await page.locator('#sc-slug').fill('Edu TCG!');
  await expect(page.locator('#sc-slug')).toHaveValue('edutcg');
  await page.getByRole('button', { name: 'Activar link' }).click();
  await expect(page.locator('.share-link')).toContainText('/v/edutcg');
  await expect(page.getByRole('button', { name: 'Desactivar' })).toBeVisible();
  // imagen de historia
  const [img] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Imagen para Instagram' }).click()]);
  expect(img.suggestedFilename()).toMatch(/\.png$/);
  // calculadora de cambio
  await page.getByRole('button', { name: /Calculadora de cambio/ }).click();
  const sheet = page.getByRole('dialog').last();
  await expect(sheet).toContainText('Doy');
  await expect(sheet.locator('.trade-verdict')).toBeVisible();
  // desactivar
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Desactivar' }).click();
  await expect(page.getByRole('button', { name: 'Activar link' })).toBeVisible();
});

test('tema: automático, claro y oscuro se guardan', async ({ page }) => {
  await skipWelcome(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./#/cuenta');
  await page.waitForLoadState('networkidle');
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await bg()).toBe('rgb(242, 236, 225)');
  await page.locator('summary', { hasText: 'Apariencia' }).click();
  await page.getByRole('button', { name: 'Oscuro' }).click();
  expect(await bg()).toBe('rgb(18, 18, 18)');
  await page.reload();
  await page.waitForLoadState('networkidle');
  expect(await bg()).toBe('rgb(18, 18, 18)');
  await page.locator('summary', { hasText: 'Apariencia' }).click();
  await page.getByRole('button', { name: 'Automático' }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await bg()).toBe('rgb(18, 18, 18)');
  await page.getByRole('button', { name: 'Claro' }).click();
  expect(await bg()).toBe('rgb(242, 236, 225)');
});

test('vitrina: referencias TCGplayer y TCGMatch con link en cada carta', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('./#/mi?tab=vitrina');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /\+ Mis repetidas/ }).click();
  const refs = page.locator('.showcase-row .price-refs').first();
  await expect(refs).toContainText('TCGplayer');
  await expect(refs).toContainText('TCGMatch');
  await expect(refs.locator('a[href*="tcgplayer.com"]')).toHaveCount(1);
  await expect(refs.locator('a[href*="tcgmatch.cl"]')).toHaveCount(1);
});
