import { expect, test, type Page } from '@playwright/test';
import { gpxFile, openRoutes } from './support';

async function importAndStart(page: Page): Promise<void> {
  await page.goto('/');
  await openRoutes(page);
  await page.locator('input[type=file]').first().setInputFiles(gpxFile());
  await page.getByRole('dialog', { name: 'Importer un parcours' }).getByRole('button', { name: /^Importer \(/ }).click();
  await expect(page.getByText(/importé/)).toBeVisible();
  const tab = page.getByRole('tab', { name: /Enregistrés/ });
  if (!(await tab.isVisible())) await openRoutes(page);
  await tab.click();
  await page.getByText('Sortie E2E').first().click();
  await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
}

test.describe('alertes au départ de la navigation', () => {
  test('prévient quand le parcours se fait de nuit', async ({ page }) => {
    // 22 h 30 à Bienne le 21 juin : le soleil est couché depuis une heure.
    await page.clock.install({ time: new Date('2025-06-21T20:30:00Z') });
    await importAndStart(page);
    await expect(page.getByText(/Parcours de nuit : le soleil est couché/)).toBeVisible();
  });

  test('ne dit rien en plein jour', async ({ page }) => {
    await page.clock.install({ time: new Date('2025-06-21T10:00:00Z') });
    await importAndStart(page);
    await expect(page.getByRole('button', { name: /Arrêter la navigation/ })).toBeVisible();
    await expect(page.getByText(/de nuit|coucher du soleil/)).toHaveCount(0);
  });
});

test('guide avant les bifurcations et les ronds-points avec les annonces du moteur', async ({ page, isMobile }) => {
  await page.addInitScript(() => {
    localStorage.setItem('offroad:settings', JSON.stringify({ state: { routingConsent: true, navVoice: false, navWarnings: true, nav3d: false }, version: 3 }));
    const state = window as unknown as { spoken: string[]; pushGps: (longitude: number) => void };
    state.spoken = [];
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class {
      text: string;
      lang = '';
      constructor(text: string) { this.text = text; }
    } });
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      speaking: false,
      pending: false,
      cancel: () => {},
      speak: (utterance: { text: string }) => state.spoken.push(utterance.text),
    } });
    const position = (longitude: number) => ({
      coords: { latitude: 47.2, longitude, accuracy: 5, altitude: 500, altitudeAccuracy: 5, heading: 90, speed: 12 },
      timestamp: Date.now(),
    }) as GeolocationPosition;
    navigator.geolocation.watchPosition = (success) => {
      state.pushGps = (longitude) => success(position(longitude));
      setTimeout(() => state.pushGps(7.1), 10);
      return 1;
    };
    navigator.geolocation.getCurrentPosition = (success) => setTimeout(() => success(position(7.1)), 0);
    navigator.geolocation.clearWatch = () => {};
  });
  await page.route('https://brouter.de/**', (route) => {
    if (route.request().method() === 'POST') return route.fulfill({ json: { profileid: 'custom_e2e' } });
    const url = new URL(route.request().url());
    expect(url.searchParams.get('turnInstructionMode')).toBe('2');
    return route.fulfill({ json: {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: [[7.1, 47.2], [7.102, 47.2], [7.104, 47.2], [7.106, 47.2]] },
        properties: {
          'track-length': '454', voicehints: [[1, 8, 0, 150, -5], [2, 13, 3, 150, 90]],
          messages: [
            ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags', 'NodeTags'],
            ['7102000', '47200000', '500', '151', '0', '0', '0', '0', '0', 'highway=residential', ''],
            ['7104000', '47200000', '500', '151', '0', '0', '0', '0', '0', 'highway=residential', 'barrier=gate'],
            ['7106000', '47200000', '500', '152', '0', '0', '0', '0', '0', 'highway=residential', ''],
          ],
        },
      }],
    } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
  const search = page.getByRole('combobox', { name: 'Destination' });
  await search.fill('47.2, 7.106');
  await page.getByRole('option').first().click();
  await expect(page.getByRole('button', { name: 'Démarrer la navigation' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
  const banner = page.getByRole('region', { name: 'Prochaine étape' });
  await expect(banner).toContainText('Restez à gauche');
  await expect(banner).not.toContainText('Guidage simplifié');
  if (isMobile) await page.getByRole('button', { name: 'Activer les annonces vocales' }).click();
  else {
    await page.getByRole('button', { name: 'Développer le panneau' }).click();
    await page.getByRole('button', { name: 'Activer la voix' }).click();
  }
  await expect.poll(() => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken.join(' '))).toContain('restez à gauche');
  const before = await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken.length);
  await page.evaluate(() => (window as unknown as { pushGps: (longitude: number) => void }).pushGps(7.10225));
  await expect(banner).toContainText('Au rond-point, prenez la 3e sortie');
  await expect.poll(() => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken.join(' '))).toContain('au rond-point, prenez la 3e sortie');
  expect(await page.evaluate((count) => (window as unknown as { spoken: string[] }).spoken.slice(count), before)).toEqual([
    expect.stringContaining('au rond-point, prenez la 3e sortie'),
  ]);
  await page.evaluate(() => (window as unknown as { pushGps: (longitude: number) => void }).pushGps(7.10226));
  await expect.poll(() => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken.join(' '))).toContain('Attention, barrière');
});

test('signale le guidage simplifié pour une trace sans intersections', async ({ page }) => {
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ latitude: 47.2, longitude: 7.1, accuracy: 5 });
  await importAndStart(page);
  await expect(page.getByRole('region', { name: 'Prochaine étape' })).toContainText('Guidage simplifié sur ce tracé', { timeout: 20_000 });
});
