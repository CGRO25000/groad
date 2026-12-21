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
