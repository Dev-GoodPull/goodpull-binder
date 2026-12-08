// Pruebas automáticas de la app (versión demo). Uso: npm test
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4300/',
    ...devices['Pixel 7'],
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: 'VITE_ALLOW_DEMO=true npx vite build --outDir dist-test --emptyOutDir && VITE_ALLOW_DEMO=true npx vite preview --outDir dist-test --port 4300 --strictPort',
    url: 'http://localhost:4300/',
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
