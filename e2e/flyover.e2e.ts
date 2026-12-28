import { expect, test } from '@playwright/test';
import { importSampleTrack, mockPlaces, terrariumTile, trackProblems } from './support';

test.describe('survol 3D accéléré', () => {
  test.describe.configure({ timeout: 90_000 });

  test('déroule le parcours en 3D, se met en pause, accélère et s’arrête', async ({ page }) => {
    const problems = trackProblems(page);
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Survol 3D accéléré' }).click();

    const bar = page.getByRole('region', { name: 'Survol 3D' });
    await expect(bar).toBeVisible();
    // Le panneau s'efface pour laisser la carte, et la vue 3D s'allume.
    await expect(page.getByRole('button', { name: 'Démarrer la navigation' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Naviguer vers une destination' })).toBeHidden();

    const slider = bar.getByRole('slider', { name: 'Position dans le parcours' });
    await expect.poll(async () => Number(await slider.inputValue()), { timeout: 20_000 }).toBeGreaterThan(0);

    await bar.getByRole('button', { name: 'Pause' }).click();
    await expect(bar.getByRole('button', { name: 'Lecture' })).toBeVisible();
    const paused = await slider.inputValue();
    await page.waitForTimeout(600);
    expect(await slider.inputValue()).toBe(paused);

    await bar.getByRole('button', { name: '×120' }).click();
    await expect(bar.getByRole('button', { name: '×120' })).toHaveAttribute('aria-pressed', 'true');
    await expect(bar.getByRole('button', { name: '×60' })).toHaveAttribute('aria-pressed', 'false');

    await slider.fill('1000');
    await expect(bar.getByRole('button', { name: 'Revoir le survol' })).toBeVisible();

    await bar.getByRole('button', { name: 'Arrêter le survol' }).click();
    await expect(bar).toBeHidden();
    await expect(page.getByRole('button', { name: 'Naviguer vers une destination' })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('montre la localité traversée, la pente, la direction et les jalons du trajet', async ({ page }) => {
    const problems = trackProblems(page);
    await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: terrariumTile() }));
    await mockPlaces(page, [
      { name: 'Villecoin', cls: 'village', lng: 7.1146, lat: 47.209 },
      { name: 'Trop loin', cls: 'hamlet', lng: 7.2, lat: 47.3 },
    ]);
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Survol 3D accéléré' }).click();

    const hud = page.getByRole('region', { name: 'Informations du trajet' });
    await expect(hud).toBeVisible();
    await expect(hud.getByText('Villecoin')).toBeVisible({ timeout: 30_000 });
    await expect(hud).toContainText(/Pente [+−]?\d+ %/, { timeout: 30_000 });
    await expect(hud).toContainText('Arrivée');
    await expect(hud).toContainText('restants');

    const bar = page.getByRole('region', { name: 'Survol 3D' });
    await bar.getByRole('button', { name: 'Pause' }).click();
    await bar.getByRole('button', { name: 'Détails du trajet' }).click();
    await expect(bar.getByRole('img', { name: /^Profil altimétrique/ })).toBeVisible();

    const filters = bar.getByRole('group', { name: 'Jalons à afficher' });
    await expect(filters.getByRole('button', { name: /^Localités · 1$/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(filters.getByRole('button', { name: /^Directions/ })).toHaveAttribute('aria-pressed', 'false');
    const stops = bar.getByRole('list', { name: 'Jalons du trajet' });
    await expect(stops.getByRole('button', { name: /Villecoin/ })).toBeVisible();
    await expect(stops).not.toContainText('Trop loin');

    // Un toucher sur un jalon y mène.
    const slider = bar.getByRole('slider', { name: 'Position dans le parcours' });
    await slider.fill('0');
    await stops.getByRole('button', { name: /Villecoin/ }).click();
    expect(Number(await slider.inputValue())).toBeGreaterThan(200);

    await filters.getByRole('button', { name: /^Localités/ }).click();
    await expect(stops.getByRole('button', { name: /Villecoin/ })).toHaveCount(0);

    const slopeSwitch = bar.getByRole('switch', { name: /Tracé coloré selon la pente/ });
    await expect(slopeSwitch).toHaveAttribute('aria-checked', 'true');
    await slopeSwitch.click();
    await expect(slopeSwitch).toHaveAttribute('aria-checked', 'false');
    expect(problems).toEqual([]);
  });

  test('sans le service de cartes, le survol le dit et continue', async ({ page }) => {
    await page.route('https://tiles.openfreemap.org/planet', (route) => route.fulfill({ json: { tiles: ['https://tiles.openfreemap.org/planet/v1/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 } }));
    await page.route('https://tiles.openfreemap.org/planet/v1/**', (route) => route.abort());
    await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.abort());
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Survol 3D accéléré' }).click();

    const hud = page.getByRole('region', { name: 'Informations du trajet' });
    await expect(hud).toContainText('Localités indisponibles', { timeout: 30_000 });
    const slider = page.getByRole('region', { name: 'Survol 3D' }).getByRole('slider', { name: 'Position dans le parcours' });
    await expect.poll(async () => Number(await slider.inputValue()), { timeout: 20_000 }).toBeGreaterThan(0);
  });
});
