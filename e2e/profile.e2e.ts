import { expect, test } from '@playwright/test';
import { allowRouting, mockRouter, terrariumTile, trackProblems } from './support';

test.describe('profil d’altitude en navigation', () => {
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async ({ page }) => {
    await allowRouting(page);
    await mockRouter(page);
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: 47.2, longitude: 7.1, accuracy: 5 });
  });

  async function chooseDestination(page: import('@playwright/test').Page): Promise<void> {
    await page.goto('/');
    await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
    await page.getByRole('combobox', { name: 'Destination' }).fill('47.2, 7.106');
    await page.getByRole('option').first().click();
  }

  test('« Naviguer » montre le profil de l’itinéraire avant le départ, puis le panneau de navigation le garde avec la position', async ({ page, isMobile }) => {
    const problems = trackProblems(page);
    await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: terrariumTile() }));
    await chooseDestination(page);

    const preview = page.getByRole('region', { name: 'Naviguer' }).getByRole('group', { name: "Profil d'altitude du parcours" });
    await expect(preview).toBeVisible({ timeout: 30_000 });
    await expect(preview.getByRole('img', { name: /^Profil altimétrique/ })).toBeVisible();
    await expect(preview).toContainText(/Dénivelé \+ [1-9]\d* m/);

    await expect(page.getByRole('button', { name: 'Démarrer la navigation' })).toBeEnabled({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    // Sur téléphone le panneau démarre réduit à une barre : le détail se lit sur grand écran.
    if (!isMobile) {
      await page.getByRole('button', { name: 'Développer le panneau' }).click();
      const live = page.getByRole('region', { name: 'Navigation' }).getByRole('group', { name: "Profil d'altitude du parcours" });
      await expect(live).toBeVisible({ timeout: 30_000 });
      await expect(live.getByRole('img', { name: /^Profil altimétrique\. Position / })).toBeVisible({ timeout: 20_000 });
    }
    expect(problems).toEqual([]);
  });

  test('sans les altitudes en ligne, l’aperçu le dit et le départ reste possible', async ({ page }) => {
    await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.abort());
    await chooseDestination(page);

    await expect(page.getByRole('region', { name: 'Naviguer' }).getByText('Altitudes indisponibles (connexion requise).')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Démarrer la navigation' })).toBeEnabled();
  });
});
