import { defineConfig, devices } from '@playwright/test';

const CI = Boolean(process.env.CI);
const PORT = 4183;
const browser = CI ? {} : { channel: 'msedge' };

/**
 * Tests de bout en bout sur la version construite en mode démo (npm run build:e2e → dist-e2e),
 * avec AniList simulé (e2e/anilist-mock.ts) : aucun appel réseau réel, résultats reproductibles.
 * En local : Microsoft Edge déjà installé. En CI : Chromium de Playwright.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    trace: 'retain-on-failure',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    serviceWorkers: 'block',
  },
  webServer: {
    command: `npx vite preview --outDir dist-e2e --port ${PORT} --strictPort --host 127.0.0.1 --bypass-lock`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !CI,
    timeout: 60_000,
  },
  projects: [
    { name: 'telephone', use: { ...devices['Pixel 7'], ...browser } },
    { name: 'ordinateur', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, ...browser } },
  ],
});
