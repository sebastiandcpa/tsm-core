import { defineConfig, devices } from '@playwright/test'

/**
 * Pruebas de extremo a extremo (TSM-QA-002).
 *
 * Corren contra la imagen real del contenedor ya levantada sobre una base
 * desechable (job `docker` de la CI). Nunca contra producción: la URL se
 * declara con E2E_BASE_URL y la cuenta con E2E_USERNAME / E2E_PASSWORD, que la
 * CI crea al vuelo con scripts/create_bootstrap_admin.py.
 *
 * Los archivos se llaman *.e2e.ts para que vitest no los recoja.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:8000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'es-PE',
    timezoneId: 'America/Lima',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
