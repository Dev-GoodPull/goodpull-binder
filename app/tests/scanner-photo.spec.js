// Escáner por foto: cartas dibujadas con el número chico abajo (clara, oscura y borrosa, y una de Perfect Order).
// La "/" a veces no se lee: el número se acepta igual si existe en el catálogo y coincide con el nombre.
import { test, expect } from '@playwright/test';

const cases = [['u1c', '161/131', 'UMBREON'], ['u2c', '161/131', 'UMBREON'], ['d1c', '098/088', 'DOUBLADE']];
for (const [file, number, name] of cases) {
  test(`escáner por foto lee ${name} ${number} (${file})`, async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('gp-onboarded', '1'); } catch {} });
    await page.goto('./');
    await page.waitForTimeout(1200);
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('goodpull-demo-v5')); s.plan = 'pro'; localStorage.setItem('goodpull-demo-v5', JSON.stringify(s)); });
    await page.reload();
    await page.getByRole('button', { name: /Escanear/ }).first().click();
    await page.locator('#scan-photo').setInputFiles(new URL(`./fixtures/${file}.jpg`, import.meta.url).pathname);
    await expect(page.locator('.scan-num')).toHaveText(number, { timeout: 60_000 });
    await expect(page.locator('.scan-pick')).toContainText(name, { ignoreCase: true });
  });
}
