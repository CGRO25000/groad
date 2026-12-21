import { expect, test, type Page } from '@playwright/test';
import { addStages, allowRouting, blankMapData, buildAutoTrip, createTrip, importRoutes, mockRouter, openRoutes, openTrips, TRIP_STAGES } from './support';

const rows = (page: Page) => page.getByRole('tabpanel').locator('section > ul > li');
const filters = (page: Page) => page.getByRole('button', { name: /^Filtres/ });

async function closePanel(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();
}

test.describe('organisation de « Mes parcours »', () => {
  test.describe.configure({ timeout: 150_000 });

  test('les parcours calculés pour un voyage se rangent dans l’onglet Voyages, pas avec les parcours créés', async ({ page }) => {
    await allowRouting(page);
    await mockRouter(page);
    await blankMapData(page);
    await page.goto('/');
    await importRoutes(page, [TRIP_STAGES[0]]);
    await buildAutoTrip(page, 'Tour auto');
    await closePanel(page);

    await openRoutes(page);
    await expect(page.getByRole('tab', { name: /^Créés \(1\)/ })).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Jura nord');
    await expect(page.getByText(/^Jour 1 ·/)).toHaveCount(0);

    await page.getByRole('tab', { name: /^Voyages \(2\)/ }).click();
    const trip = page.getByRole('region', { name: 'Voyage Tour auto' });
    await expect(trip.locator(':scope > ul > li')).toHaveCount(2);
    await expect(trip).toContainText('Jour 1 ·');
    await expect(trip).toContainText('Étape 1 · itinéraire automatique');
    await expect(trip).toContainText(/2 étapes/);

    await trip.getByRole('button', { name: /^Tour auto/, expanded: true }).click();
    await expect(trip.locator(':scope > ul > li')).toHaveCount(0);
    await trip.getByRole('button', { name: /^Tour auto/, expanded: false }).click();
    await expect(trip.locator(':scope > ul > li')).toHaveCount(2);

    await trip.getByRole('button', { name: 'Ouvrir le voyage Tour auto' }).click();
    await expect(page.getByRole('heading', { name: 'Tour auto' })).toBeVisible();
  });

  test('un parcours créé qui sert à un voyage le dit et se filtre', async ({ page }) => {
    await page.goto('/');
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Tour manuel');
    await addStages(page, ['Jura nord']);
    await closePanel(page);

    await openRoutes(page);
    await expect(page.getByRole('tab', { name: /^Voyages/ })).toBeVisible();
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).filter({ hasText: 'Jura nord' })).toContainText('Voyage : Tour manuel · jour 1');

    await filters(page).click();
    await page.getByRole('radio', { name: 'Dans un voyage' }).click();
    await expect(page.getByText(/1 sur 3 parcours/)).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole('radio', { name: 'Hors voyage' }).click();
    await expect(page.getByText(/2 sur 3 parcours/)).toBeVisible();
    await page.getByRole('button', { name: 'Retirer le filtre Hors voyage' }).click();
    await expect(rows(page)).toHaveCount(3);

    // Le nom du voyage se cherche comme le reste.
    await page.getByRole('searchbox', { name: 'Rechercher dans la liste' }).fill('manuel');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Jura nord');
  });

  test('filtres précis, pastilles de résumé, tri et regroupement', async ({ page }) => {
    await page.goto('/');
    await importRoutes(page);
    await openRoutes(page);
    await expect(page.getByText(/^3 parcours · /)).toBeVisible();

    await filters(page).click();
    const min = page.getByLabel(/^Distance min\./);
    await min.fill('3,4');
    await min.press('Enter');
    await expect(page.getByText(/1 sur 3 parcours/)).toBeVisible();
    await expect(rows(page).first()).toContainText('Jura centre');
    await expect(filters(page)).toHaveAccessibleName('Filtres : 1 actif');
    await expect(page.getByRole('list', { name: 'Filtres actifs' })).toContainText('Au moins 3.4 km');

    // Les filtres restent quand on referme le panneau.
    await closePanel(page);
    await openRoutes(page);
    await expect(page.getByText(/1 sur 3 parcours/)).toBeVisible();

    await page.getByRole('button', { name: 'Retirer le filtre Au moins 3.4 km' }).click();
    await expect(page.getByText(/^3 parcours · /)).toBeVisible();

    await filters(page).click();
    await page.getByLabel('Trier par').selectOption('nameDesc');
    await expect(rows(page).first()).toContainText('Jura sud');
    await page.getByLabel('Regrouper par').selectOption('activity');
    await expect(page.getByRole('heading', { name: /^Voiture/ })).toBeVisible();

    await page.getByRole('button', { name: 'Surtout route' }).click();
    await expect(page.getByRole('list', { name: 'Filtres actifs' })).toContainText('Surtout route');
    await page.getByRole('button', { name: 'Réinitialiser' }).click();
    await expect(page.getByText(/^3 parcours · /)).toBeVisible();
  });

  test('le tri et le regroupement choisis sont gardés après un rechargement', async ({ page }) => {
    await page.goto('/');
    await importRoutes(page);
    await openRoutes(page);
    await filters(page).click();
    await page.getByLabel('Trier par').selectOption('shortest');
    await page.getByLabel('Regrouper par').selectOption('month');

    await page.reload();
    await openRoutes(page);
    await filters(page).click();
    await expect(page.getByLabel('Trier par')).toHaveValue('shortest');
    await expect(page.getByLabel('Regrouper par')).toHaveValue('month');
  });
});
