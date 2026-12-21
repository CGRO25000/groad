import { expect, test } from '@playwright/test';
import { openRoutes } from './support';

// Parcours déjà calculé, avec tous les types de voie : le détail doit les distinguer et les nommer.
const FINE_ROUTE = {
  format: 'groad',
  version: 1,
  kind: 'route',
  exportedAt: 1,
  route: {
    name: 'Parcours types de voie',
    activity: '4x4',
    points: [
      [7.1, 47.2],
      [7.14, 47.22],
    ],
    closed: false,
    legs: [
      {
        coords: [
          [7.1, 47.2],
          [7.11, 47.205],
          [7.12, 47.21],
          [7.13, 47.215],
          [7.14, 47.22],
        ],
        split: { road: 1000, track: 800, path: 100, gravel: 1200, rough: 300, cobble: 200 },
        surface: [
          [0, 'road'],
          [1000, 'gravel'],
          [2200, 'track'],
          [3000, 'rough'],
          [3300, 'cobble'],
          [3500, 'path'],
        ],
      },
    ],
  },
};

test.describe('types de voie', () => {
  test("le détail d'un parcours nomme tous les types de voie rencontrés", async ({ page }) => {
    await page.goto('/');
    await openRoutes(page);
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'types.groad.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(FINE_ROUTE)),
    });
    // Un fichier Groad est importé directement, sans écran de confirmation.
    await expect(page.getByText(/import/i).first()).toBeVisible();
    await page.getByText('Parcours types de voie').first().click();

    const bar = page.getByRole('img', { name: /^Répartition/ });
    await expect(bar).toBeVisible();
    const label = (await bar.getAttribute('aria-label')) ?? '';
    for (const kind of ['Route', 'Pavés', 'Piste empierrée', 'Piste', 'Terrain difficile', 'Sentier']) expect(label).toContain(kind);
    // La légende sous la barre détaille chaque type avec sa part et sa distance.
    await expect(page.getByText(/Piste empierrée \d+ % · /)).toBeVisible();
  });
});
