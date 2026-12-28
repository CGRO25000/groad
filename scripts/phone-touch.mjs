// Ouvre l'application dans une vraie fenêtre de navigateur configurée comme un téléphone (écran tactile, Pixel 7), avec les services en ligne simulés.
//   npm run phone:touch              Pixel 7 (412 × 800)
//   npm run phone:touch -- --small   petit téléphone (360 × 640)
//   npm run phone:touch -- --live    vrais services en ligne au lieu des services simulés
// Le profil d'essai est créé dans la fenêtre seulement : rien n'est écrit dans votre navigateur habituel.
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { createServer } from 'vite';

const args = new Set(process.argv.slice(2));
const small = args.has('--small');
const live = args.has('--live');
// Contrôle automatique (sans fenêtre) : PHONE_CHECK=capture.png enregistre une capture et s'arrête.
const check = process.env.PHONE_CHECK;
const viewport = small ? { width: 360, height: 640 } : { width: 412, height: 800 };

const server = await createServer({ server: { host: '127.0.0.1', port: 5174, strictPort: false, open: false } });
await server.listen();
const url = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:5174/';

let browser;
for (const channel of ['msedge', 'chrome', undefined]) {
  try {
    browser = await chromium.launch({ headless: Boolean(check), channel });
    break;
  } catch {
    // navigateur suivant
  }
}
if (!browser) {
  console.error('Aucun navigateur Chromium trouvé : installez Edge ou Chrome, ou lancez « npx playwright install chromium ».');
  await server.close();
  process.exit(1);
}

const context = await browser.newContext({
  ...devices['Pixel 7'],
  viewport,
  screen: viewport,
  permissions: ['geolocation'],
  geolocation: { latitude: 47.2, longitude: 7.1 },
  serviceWorkers: 'block',
});

const profile = { id: 'demo', ns: 'groad-demo', name: 'Démo', provider: 'local', createdAt: 0, lastLoginAt: 0 };
await context.addInitScript(({ profile: demo, consents }) => {
  if (localStorage.getItem('groad:accounts')) return;
  localStorage.setItem('groad:accounts', JSON.stringify([demo]));
  localStorage.setItem('groad:session', JSON.stringify({ id: demo.id, at: Date.now() }));
  localStorage.setItem(`${demo.ns}:settings`, JSON.stringify({ state: { defaultActivity: '4x4', ...consents }, version: 4 }));
}, { profile, consents: live ? {} : { routingConsent: true, geocodingConsent: true } });

if (!live) {
  await context.addInitScript({ path: fileURLToPath(new URL('../public/demo-services.js', import.meta.url)) });
  await context.addInitScript(() => window.GroadDemo.install(window, { latencyMs: 300 }));
}

const page = await context.newPage();
await page.goto(url);
console.log(`Groad s'affiche dans une fenêtre tactile (${viewport.width} × ${viewport.height}) : ${url}`);
console.log(live ? 'Services en ligne réels.' : 'Services en ligne simulés (adresses, itinéraires, villes) ; les tuiles de carte restent réelles.');
console.log('Fermez la fenêtre pour arrêter.');

if (check) {
  await page.getByRole('button', { name: 'Naviguer vers une destination' }).waitFor({ timeout: 20_000 });
  await page.screenshot({ path: check });
  await browser.close();
} else {
  await new Promise((resolve) => browser.on('disconnected', resolve));
}
await server.close();
