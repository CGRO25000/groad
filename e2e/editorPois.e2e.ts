import { expect, test } from '@playwright/test';
import { blankMapData, openRoutes } from './support';

// Parcours enregistré portant deux points d'intérêt, prêt à importer.
const ROUTE = {
  format: 'groad',
  version: 1,
  kind: 'route',
  exportedAt: 1,
  route: {
    name: 'Parcours à points',
    activity: '4x4',
    points: [
      [7.1, 47.2],
      [7.14, 47.2],
    ],
    closed: false,
    legs: [
      {
        coords: [
          [7.1, 47.2],
          [7.14, 47.2],
        ],
        split: { road: 600, track: 1200, path: 200 },
      },
    ],
    pois: [
      { kind: 'view', name: 'Belvédère', lngLat: [7.12, 47.2005], note: 'Coucher de soleil' },
      { kind: 'fuel', name: 'Station Avia', lngLat: [7.13, 47.2002] },
    ],
  },
};

test.describe('points d’intérêt dans la création de parcours', () => {
  test('un nouveau parcours a sa section, sans loupe, et on y cherche des lieux', async ({ page }) => {
    await blankMapData(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Créer un parcours' }).click();
    await expect(page.getByRole('region', { name: 'Édition du parcours' })).toBeVisible();

    await expect(page.getByRole('button', { name: "Points d'intérêt" })).toHaveCount(0);
    const section = page.getByRole('region', { name: "Points d'intérêt" });
    await expect(section).toBeVisible();
    await expect(section).toContainText('Aucun point d’intérêt');

    const toggle = section.getByRole('button', { name: 'Chercher des lieux' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(section.getByRole('radiogroup', { name: 'Catégorie' })).toBeVisible();
    await section.getByRole('button', { name: 'Rechercher', exact: true }).click();
    await expect(section.getByText('Rien trouvé dans cette zone.')).toBeVisible({ timeout: 30_000 });

    await toggle.click();
    await expect(section.getByRole('radiogroup', { name: 'Catégorie' })).toHaveCount(0);
  });

  test('un parcours modifié montre ses points avec leur catégorie et permet de les retirer', async ({ page }) => {
    await page.goto('/');
    await openRoutes(page);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'points.groad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(ROUTE)) });
    await expect(page.getByText(/importé/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Modifier', exact: true }).click();

    const section = page.getByRole('region', { name: "Points d'intérêt" });
    await expect(section.getByRole('heading', { name: /Points d’intérêt \(2\)/ })).toBeVisible();
    await expect(section).toContainText('Belvédère');
    await expect(section).toContainText('Point de vue');
    await expect(section).toContainText('Coucher de soleil');
    await expect(section).toContainText('Station Avia');
    await expect(section).toContainText('Station-service');

    await section.getByRole('button', { name: 'Retirer Belvédère' }).click();
    await expect(section).not.toContainText('Belvédère');
    await expect(section.getByRole('heading', { name: /Points d’intérêt \(1\)/ })).toBeVisible();
    await section.getByRole('button', { name: 'Retirer Station Avia' }).click();
    await expect(section).toContainText('Aucun point d’intérêt');
  });
});
