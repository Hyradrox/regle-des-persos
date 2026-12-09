import { defineConfig, devices } from '@playwright/test';

const CI = Boolean(process.env.CI);
const PORT = 4183;
const AUTH_PORT = 4184;
const browser = CI ? {} : { channel: 'msedge' };

/**
 * Tests de bout en bout sur deux versions construites :
 * - dist-e2e (npm run build:e2e) : mode démo ;
 * - dist-e2e-auth (npm run build:e2e-auth) : mode connecté, Supabase simulé par e2e/connexion.spec.ts.
 * AniList est simulé (e2e/anilist-mock.ts) : aucun appel réseau réel, résultats reproductibles.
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
  webServer: [
    {
      command: `npx vite preview --outDir dist-e2e --port ${PORT} --strictPort --host 127.0.0.1 --bypass-lock`,
      url: `http://127.0.0.1:${PORT}/`,
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    {
      command: `npx vite preview --outDir dist-e2e-auth --port ${AUTH_PORT} --strictPort --host 127.0.0.1 --bypass-lock`,
      url: `http://127.0.0.1:${AUTH_PORT}/`,
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
  ],
  projects: [
    { name: 'telephone', testIgnore: /connexion\.spec\.ts/, use: { ...devices['Pixel 7'], ...browser } },
    { name: 'ordinateur', testIgnore: /connexion\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, ...browser } },
    {
      name: 'connexion',
      testMatch: /connexion\.spec\.ts/,
      use: { ...devices['Pixel 7'], baseURL: `http://127.0.0.1:${AUTH_PORT}/`, ...browser },
    },
  ],
});
