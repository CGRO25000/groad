import { expect, test, type Page } from '@playwright/test';
import { importRoutes, mockForecast, openRoutes, TRIP_STAGES } from './support';

// Ouvre le détail d'un parcours importé, météo en ligne déjà autorisée, et charge les prévisions.
async function openForecast(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('offroad:settings', JSON.stringify({ state: { weatherConsent: true }, version: 4 })));
  await page.goto('/');
  await importRoutes(page, TRIP_STAGES.slice(0, 1));
  await openRoutes(page);
  await page.getByText('Jura nord').first().click();
  const load = page.getByRole('button', { name: 'Voir la météo sur le parcours' });
  await load.scrollIntoViewIfNeeded();
  await load.click();
  await expect(page.getByRole('group', { name: 'Animation de la météo sur le trajet' })).toBeVisible();
}

test.describe('météo en direct le long du trajet', () => {
  test('le curseur parcourt le trajet et le ciel change avec la prévision', async ({ page }) => {
    const asked = await mockForecast(page);
    await openForecast(page);
    // Seules des coordonnées arrondies partent vers le service de météo.
    expect(asked.length).toBeGreaterThan(0);
    expect(asked[0]).toMatch(/latitude=\d+\.\d\d,\d+\.\d\d/);

    const player = page.getByRole('group', { name: 'Animation de la météo sur le trajet' });
    const reading = player.getByRole('group', { name: 'Météo à la position choisie' });
    const slider = player.getByRole('slider', { name: 'Position sur le trajet' });

    await slider.focus();
    await slider.press('Home');
    await expect(reading).toContainText('km 0.0');
    await expect(reading).toContainText(/16 °C/);
    await expect(reading).toContainText('pluie 0,0 mm/h');
    await expect(slider).toHaveAttribute('aria-valuetext', /Dégagé/);

    await slider.press('End');
    await expect(reading).toContainText(/9 °C/);
    await expect(reading).toContainText('pluie 2,4 mm/h');
    await expect(slider).toHaveAttribute('aria-valuetext', /Pluie/);

    // La frise annonce les deux ambiances rencontrées.
    const legend = player.getByRole('list', { name: 'Couleurs de la frise' });
    await expect(legend).toContainText('Dégagé');
    await expect(legend).toContainText('Pluie');
  });

  test('la lecture avance toute seule, se met en pause et reprend', async ({ page }) => {
    await mockForecast(page);
    await openForecast(page);
    const player = page.getByRole('group', { name: 'Animation de la météo sur le trajet' });
    const slider = player.getByRole('slider', { name: 'Position sur le trajet' });
    await slider.focus();
    await slider.press('Home');
    await expect(slider).toHaveValue('0');

    await player.getByRole('button', { name: 'Lancer la météo du trajet' }).click();
    await expect.poll(async () => Number(await slider.inputValue()), { timeout: 10_000 }).toBeGreaterThan(0);
    await player.getByRole('button', { name: 'Pause', exact: true }).click();
    const stopped = await slider.inputValue();
    await page.waitForTimeout(600);
    expect(await slider.inputValue()).toBe(stopped);

    await expect(player.getByRole('button', { name: 'Reprendre' })).toBeVisible();
    await player.getByRole('button', { name: 'Reprendre' }).click();
    await expect.poll(async () => Number(await slider.inputValue()), { timeout: 10_000 }).toBeGreaterThan(Number(stopped));
    await player.getByRole('button', { name: 'Pause', exact: true }).click();
  });

  test('déplacer le curseur à la main arrête la lecture', async ({ page }) => {
    await mockForecast(page);
    await openForecast(page);
    const player = page.getByRole('group', { name: 'Animation de la météo sur le trajet' });
    const slider = player.getByRole('slider', { name: 'Position sur le trajet' });
    await player.getByRole('button', { name: 'Lancer la météo du trajet' }).click();
    await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await slider.focus();
    await slider.press('End');
    await expect(player.getByRole('button', { name: /^(Revoir la météo du trajet|Reprendre)$/ })).toBeVisible();
    await expect(slider).toHaveAttribute('aria-valuetext', /Pluie/);
  });
});
