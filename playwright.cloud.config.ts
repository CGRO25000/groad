import { defineConfig, devices } from '@playwright/test';

// Essais de bout en bout du service en ligne (Supabase simulé) : l'application est construite avec une adresse et une clé factices
// (scripts/e2e-cloud.mjs) dans dist-cloud, pour que ces tests ne dépendent d'aucun vrai projet.
const PORT = 4304;
const channel = process.env.PW_CHANNEL || undefined;

const ORIGIN = `http://127.0.0.1:${PORT}`;
const profile = { id: 'e2e-profile', ns: 'offroad', name: 'Testeur', provider: 'local', createdAt: 0, lastLoginAt: 0 };
const signedIn = {
  cookies: [],
  origins: [
    {
      origin: ORIGIN,
      localStorage: [
        { name: 'groad:accounts', value: JSON.stringify([profile]) },
        { name: 'groad:session', value: JSON.stringify({ id: profile.id, at: 0 }) },
      ],
    },
  ],
};

export default defineConfig({
  testDir: './e2e-cloud',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report-cloud' }]] : 'list',
  use: {
    baseURL: ORIGIN,
    serviceWorkers: 'block',
    storageState: signedIn,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'bureau', use: { ...devices['Desktop Chrome'], channel } }],
  webServer: {
    command: `node node_modules/vite/bin/vite.js preview --outDir dist-cloud --host 127.0.0.1 --port ${PORT} --strictPort --bypass-lock`,
    url: ORIGIN,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
