import { defineConfig, devices } from '@playwright/test';

const PORT = 4303;
// En local, PW_CHANNEL=msedge (ou chrome) évite de télécharger un navigateur ; en CI, Chromium est installé par `playwright install`.
const channel = process.env.PW_CHANNEL || undefined;

// Profil d'essai déjà connecté (espace historique « offroad ») : les tests partent de la carte. Les tests de connexion repartent d'un navigateur vierge.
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
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: ORIGIN,
    // Le service worker de cache hors ligne n'est pas l'objet de ces tests : il fausserait les requêtes observées.
    serviceWorkers: 'block',
    storageState: signedIn,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'bureau', use: { ...devices['Desktop Chrome'], channel } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel } },
  ],
  webServer: {
    // Teste le build de production (CSP comprise) : `npm run build` doit avoir été lancé avant.
    // `--bypass-lock` : Vite 8 refuse sinon un second serveur de prévisualisation si l'utilisateur en a déjà un ouvert.
    command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${PORT} --strictPort --bypass-lock`,
    url: ORIGIN,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
