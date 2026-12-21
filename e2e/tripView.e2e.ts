import { expect, test, type Page } from '@playwright/test';
import { addPlace, addStages, AUTO_PLACES, createTrip, importRoutes, openTrips } from './support';

const stagesList = (page: Page) => page.getByRole('list', { name: 'Étapes du voyage' }).locator(':scope > li');
const panel = (page: Page) => page.getByRole('dialog', { name: /^Voyage/ });

test.describe('voyage ouvert', () => {
  test.describe.configure({ timeout: 120_000 });

  test('tout le voyage est affiché sur la carte dès qu’il a des étapes, et à chaque ouverture', async ({ page }) => {
    await page.goto('/');
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Tour du Jura');
    await expect(panel(page).getByRole('button', { name: 'Carte', exact: true })).toBeDisabled();

    await addStages(page);
    const hide = panel(page).getByRole('button', { name: 'Masquer', exact: true });
    await expect(hide).toHaveAttribute('aria-pressed', 'true');
    await expect(panel(page).getByRole('button', { name: 'Tout voir' })).toBeVisible();

    await hide.click();
    await expect(panel(page).getByRole('button', { name: 'Carte', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(panel(page).getByRole('button', { name: 'Tout voir' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Retour à la liste' }).click();
    await page.getByRole('list', { name: 'Voyages' }).getByRole('listitem').first().getByRole('button').first().click();
    await expect(panel(page).getByRole('button', { name: 'Masquer', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('les étapes montrent le jour, les chiffres clés et la difficulté', async ({ page }) => {
    await page.goto('/');
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Tour du Jura');
    await addStages(page);

    const first = stagesList(page).nth(0);
    await expect(first).toContainText('Jour 1');
    await expect(first).toContainText('Distance');
    await expect(first).toContainText('Durée');
    await expect(first).toContainText('Difficulté');
    await expect(first.getByRole('button', { name: "Détails de l'étape 1" })).toBeVisible();
  });

  test('les statistiques détaillent la difficulté jour par jour', async ({ page }) => {
    await page.goto('/');
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Tour du Jura');
    await addStages(page);
    await page.getByRole('tab', { name: 'Stats', exact: true }).click();

    await expect(page.getByRole('img', { name: /difficulté du voyage/i })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Légende des passages difficiles' })).toBeVisible();
    const days = page.getByRole('list', { name: 'Difficulté par jour' }).locator(':scope > li');
    await expect(days).toHaveCount(3);
    await expect(days.nth(0)).toContainText('Jour 1');
    await expect(days.nth(0)).toContainText(/Facile|Moyen|Difficile/);
    await expect(days.nth(2)).toContainText('Jour 3');
  });

  test('la saisie des lieux de l’itinéraire automatique est mise en avant', async ({ page }) => {
    await page.goto('/');
    await openTrips(page);
    await createTrip(page, 'Tour auto');

    const section = page.getByRole('region', { name: 'Itinéraire automatique' });
    await expect(section.getByRole('heading', { name: 'Par où commence le voyage ?' })).toBeVisible();
    await expect(section.getByRole('combobox', { name: 'Ajouter un lieu au voyage' })).toBeVisible();
    await addPlace(page, AUTO_PLACES[0]);
    await expect(section.getByRole('heading', { name: 'Où arrive-t-il ?' })).toBeVisible();
    await addPlace(page, AUTO_PLACES[1]);
    await expect(section.getByRole('heading', { name: 'Ajouter un lieu' })).toBeVisible();
  });
});
