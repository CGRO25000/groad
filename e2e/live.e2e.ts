import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { FIX, LIVE_ID, LIVE_KEY, mockGps, mockLiveApi, type LiveApi } from './liveApiMock';

const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied?: string }).copied ?? '');

async function openLive(page: Page) {
  await page.getByRole('button', { name: 'Outils', exact: true }).click();
  await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Suivi en direct/ }).click();
  const panel = page.getByRole('dialog', { name: 'Suivi en direct' });
  await expect(panel).toBeVisible();
  return panel;
}

async function startSharing(page: Page, name = 'Tour du Jura') {
  const panel = await openLive(page);
  await panel.getByLabel(/Nom affiché/).fill(name);
  await panel.getByRole('button', { name: 'Démarrer le partage en direct' }).click();
  await expect(panel.getByRole('textbox', { name: 'Lien de suivi' })).toBeVisible();
  return panel;
}

async function violations(page: Page): Promise<string[]> {
  await page.waitForTimeout(600);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('.maplibregl-ctrl, .maplibregl-canvas').analyze();
  return result.violations.map((v) => `${v.id} (${v.impact}) : ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

async function smallTargets(page: Page): Promise<string[]> {
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]), select, textarea, [role=switch]')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || el.closest('.maplibregl-ctrl, [aria-hidden="true"]')) continue;
      if (r.width < 43.5 || r.height < 43.5) found.push(`${el.tagName.toLowerCase()} « ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40)} » ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return found;
  });
}

test.describe('partage de la position en direct', () => {
  let api: LiveApi;
  test.beforeEach(async ({ page }) => {
    await mockGps(page);
    api = await mockLiveApi(page);
  });

  test('on démarre, le lien apparaît, la position part avec la clé, et on arrête', async ({ page }) => {
    await page.goto('/');
    const panel = await openLive(page);
    // Avant le départ : ce qui est envoyé et pendant combien de temps est écrit en clair.
    await expect(panel).toContainText('toutes les 10 secondes');
    await expect(panel).toContainText('12 heures');

    await panel.getByLabel(/Nom affiché/).fill('Tour du Jura');
    await panel.getByRole('button', { name: 'Démarrer le partage en direct' }).click();

    const link = panel.getByRole('textbox', { name: 'Lien de suivi' });
    await expect(link).toHaveValue(`http://127.0.0.1:4303/live.html#${LIVE_ID}`);
    expect(api.created).toEqual([{ name: 'Tour du Jura', route: null }]);
    // La clé d'écriture n'est pas dans le lien.
    expect(await link.inputValue()).not.toContain(LIVE_KEY);

    await expect.poll(() => api.puts.length).toBeGreaterThan(0);
    expect(api.puts[0].auth).toBe(`Bearer ${LIVE_KEY}`);
    expect(api.puts[0].body.position).toMatchObject({ lat: 47.1368, lng: 7.2476, accuracy: 8 });
    await expect(panel).toContainText('Dernière position envoyée');

    await panel.getByRole('button', { name: 'Copier le lien' }).click();
    expect(await copied(page)).toBe(`http://127.0.0.1:4303/live.html#${LIVE_ID}`);
    await panel.getByRole('button', { name: 'QR code', exact: true }).click();
    await expect(panel.getByRole('img', { name: 'QR code du lien de suivi en direct' })).toBeVisible();

    // Un rappel reste sur la carte, panneau fermé.
    await panel.getByRole('button', { name: 'Fermer', exact: true }).click();
    const banner = page.getByRole('region', { name: 'Partage en direct' });
    await expect(banner).toBeVisible();

    await banner.getByRole('button', { name: 'Position partagée' }).click();
    await page.getByRole('dialog', { name: 'Suivi en direct' }).getByRole('button', { name: 'Arrêter le partage' }).click();
    await expect.poll(() => api.deletes.length).toBe(1);
    expect(api.deletes[0].auth).toBe(`Bearer ${LIVE_KEY}`);
    await expect(banner).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Démarrer le partage en direct' })).toBeVisible();
  });

  test('on arrête depuis le rappel de la carte', async ({ page }) => {
    await page.goto('/');
    const panel = await startSharing(page);
    await panel.getByRole('button', { name: 'Fermer', exact: true }).click();
    await page.getByRole('region', { name: 'Partage en direct' }).getByRole('button', { name: 'Arrêter le partage de position' }).click();
    await expect.poll(() => api.deletes.length).toBe(1);
    await expect(page.getByRole('region', { name: 'Partage en direct' })).toHaveCount(0);
  });

  test('le partage reprend après un rechargement de la page', async ({ page }) => {
    await page.goto('/');
    await startSharing(page);
    await expect.poll(() => api.puts.length).toBeGreaterThan(0);
    const before = api.puts.length;

    await page.reload();
    await expect(page.getByRole('region', { name: 'Partage en direct' })).toBeVisible();
    await expect.poll(() => api.puts.length, { timeout: 20_000 }).toBeGreaterThan(before);
    expect(api.created).toHaveLength(1);
  });

  test('un partage terminé côté serveur s’arrête sans insister', async ({ page }) => {
    await page.goto('/');
    await startSharing(page);
    await expect.poll(() => api.puts.length).toBeGreaterThan(0);
    api.putStatus = 404;
    await expect(page.getByRole('region', { name: 'Partage en direct' })).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByText('Le partage en direct a pris fin.')).toBeVisible();
  });

  test('sans service de suivi sur cet hébergement, l’erreur est claire et rien ne démarre', async ({ page }) => {
    api.createStatus = 404;
    await page.goto('/');
    const panel = await openLive(page);
    await panel.getByRole('button', { name: 'Démarrer le partage en direct' }).click();
    await expect(panel.getByRole('alert')).toContainText("n'est pas disponible ici");
    await expect(page.getByRole('region', { name: 'Partage en direct' })).toHaveCount(0);
    expect(api.puts).toHaveLength(0);
  });

  test('le panneau et le rappel sont accessibles', async ({ page, isMobile }) => {
    await page.goto('/');
    const panel = await openLive(page);
    expect(await violations(page)).toEqual([]);
    if (isMobile) expect(await smallTargets(page)).toEqual([]);

    await panel.getByLabel(/Nom affiché/).fill('Tour du Jura');
    await panel.getByRole('button', { name: 'Démarrer le partage en direct' }).click();
    await expect(panel.getByRole('textbox', { name: 'Lien de suivi' })).toBeVisible();
    await expect.poll(() => api.puts.length).toBeGreaterThan(0);
    expect(await violations(page)).toEqual([]);
    if (isMobile) expect(await smallTargets(page)).toEqual([]);

    await panel.getByRole('button', { name: 'Fermer', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Partage en direct' })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    if (isMobile) expect(await smallTargets(page)).toEqual([]);
  });
});

test.describe('page de suivi', () => {
  let api: LiveApi;
  const url = `/live.html#${LIVE_ID}`;

  test.beforeEach(async ({ page }) => {
    // Les tuiles de la carte ne sont pas l'objet de ces tests.
    await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    api = await mockLiveApi(page);
    api.name = 'Tour du Jura';
    api.position = { lng: FIX.lng, lat: FIX.lat, accuracy: 8, speed: 12, heading: 90, at: Date.now() };
    api.route = [
      [7.24, 47.13],
      [7.25, 47.14],
    ];
  });

  test('montre le nom, la position et ses détails, sans connexion', async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'Tour du Jura' })).toBeVisible();
    await expect(page.getByText(/Position mise à jour (à l'instant|il y a \d+ s)/)).toBeVisible();
    await expect(page.getByText('43 km/h')).toBeVisible();
    await expect(page.getByText('90° E')).toBeVisible();
    await expect(page.getByText('±8 m')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ouvrir dans OpenStreetMap' })).toHaveAttribute('href', /mlat=47\.1368&mlon=7\.2476/);
    await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
    // Une page de suivi n'embarque ni l'application ni l'identification d'un profil.
    await expect(page.getByRole('button', { name: 'Mes parcours' })).toHaveCount(0);
  });

  test('suit la position : elle se rafraîchit seule', async ({ page }) => {
    await page.goto(url);
    await expect(page.getByText('43 km/h')).toBeVisible();
    api.position = { ...api.position!, speed: 5 };
    await expect(page.getByText('18 km/h')).toBeVisible({ timeout: 20_000 });
  });

  test('signale une position ancienne', async ({ page }) => {
    api.ageMs = 5 * 60_000;
    await page.goto(url);
    await expect(page.getByText(/Pas de nouvelle position depuis 5 min/)).toBeVisible();
  });

  test('dit quand le partage est terminé', async ({ page }) => {
    api.ended = true;
    api.position = null;
    api.route = null;
    await page.goto(url);
    await expect(page.getByText('Le partage est terminé.')).toBeVisible();
  });

  test('un lien faux ou expiré le dit clairement', async ({ page }) => {
    await page.goto('/live.html#abc');
    await expect(page.getByRole('heading', { name: 'Lien de suivi invalide' })).toBeVisible();

    api.getStatus = 404;
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'Ce partage n’existe plus' })).toBeVisible();
  });

  test('reprend tout seul quand le service redevient joignable', async ({ page }) => {
    api.getStatus = 500;
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'Service injoignable' })).toBeVisible();
    api.getStatus = null;
    await expect(page.getByRole('heading', { name: 'Tour du Jura' })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`accessibilité, thème ${scheme}`, async ({ page, isMobile }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(url);
      await expect(page.getByRole('heading', { name: 'Tour du Jura' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      if (isMobile) expect(await smallTargets(page)).toEqual([]);
    });
  }
});
