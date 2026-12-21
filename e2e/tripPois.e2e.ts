import { expect, test, type Page } from '@playwright/test';
import { addStages, blankMapData, copied, createTrip, importRoutes, openTrips, spyClipboard, TRIP_STAGES } from './support';

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const poiList = (page: Page) => page.getByRole('list', { name: "Points d'intérêt du jour 1" }).locator(':scope > li');

// Voyage d'une étape (Jura nord, 3 km vers l'est) dont le détail est déplié.
async function openStage(page: Page, options: { blank?: boolean } = {}): Promise<void> {
  if (options.blank !== false) await blankMapData(page);
  await page.goto('/');
  await importRoutes(page, [TRIP_STAGES[0]]);
  await openTrips(page);
  await createTrip(page, 'Tour POI');
  await addStages(page, [TRIP_STAGES[0].name]);
  await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
  await expect(page.getByText('Points d’intérêt de la journée')).toBeVisible();
}

async function addByCoordinates(page: Page, coordinates: string, fields: { kind?: string; name?: string; note?: string }): Promise<void> {
  await page.getByRole('button', { name: 'Ajouter un lieu' }).click();
  const search = page.getByRole('combobox', { name: "Lieu du point d'intérêt" });
  await search.fill(coordinates);
  await expect(page.getByRole('option').first()).toBeVisible();
  await search.press('Enter');
  if (fields.kind) await page.getByRole('combobox', { name: 'Catégorie' }).selectOption(fields.kind);
  if (fields.name) await page.getByLabel("Nom du point d'intérêt").fill(fields.name);
  if (fields.note) await page.getByLabel("Note du point d'intérêt").fill(fields.note);
  await page.getByRole('button', { name: /^Ajouter à la journée 1$/ }).click();
}

test.describe('points d’intérêt d’une journée', () => {
  test.describe.configure({ timeout: 150_000 });

  test('on ajoute, on modifie et on supprime un point d’intérêt, et il se retrouve partout', async ({ page }) => {
    await spyClipboard(page);
    await openStage(page);
    await expect(page.getByText(/Aucun point d’intérêt\./)).toBeVisible();

    // Un lieu saisi par ses coordonnées, à une centaine de mètres de la route.
    await addByCoordinates(page, '47.2010, 7.12', { kind: 'view', name: 'Belvédère du Doubs', note: 'Coucher de soleil' });
    await expect(poiList(page)).toHaveCount(1);
    await expect(poiList(page).first()).toContainText('Belvédère du Doubs');
    await expect(poiList(page).first()).toContainText('Coucher de soleil');
    await expect(poiList(page).first()).toContainText('Point de vue');
    await expect(poiList(page).first()).toContainText(/km 1\.\d/);
    await expect(poiList(page).first()).toContainText(/vers \d\d:\d\d/);

    await page.getByRole('button', { name: 'Modifier Belvédère du Doubs' }).click();
    await page.getByLabel('Nom', { exact: true }).fill('Belvédère');
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(poiList(page).first()).toContainText('Belvédère');
    await expect(page.getByRole('button', { name: 'Supprimer Belvédère' })).toBeVisible();

    // Replié, le détail de l'étape le résume.
    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    await expect(page.getByText(/1 point d’intérêt : Belvédère/)).toBeVisible();

    await tab(page, 'Préparer').click();
    const overview = page.getByRole('list', { name: "Points d'intérêt par jour" });
    await expect(overview).toContainText('Belvédère');
    await expect(overview).toContainText('Point de vue');
    await expect(overview).toContainText('Coucher de soleil');

    await tab(page, 'Partager').click();
    await page.getByRole('button', { name: 'Copier le résumé' }).click();
    await expect.poll(() => copied(page)).toContain('Points d’intérêt : Belvédère (Coucher de soleil)');

    await tab(page, 'Stats').click();
    await expect(page.getByRole('heading', { name: 'Points d’intérêt sur les étapes' })).toBeVisible();

    // Le point est enregistré avec le parcours : il survit au rechargement.
    await page.reload();
    await openTrips(page);
    await page.getByRole('list', { name: 'Voyages' }).getByRole('listitem').first().getByRole('button').first().click();
    await expect(page.getByText(/1 point d’intérêt : Belvédère/)).toBeVisible();

    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    await page.getByRole('button', { name: 'Supprimer Belvédère' }).click();
    await expect(page.getByText(/Aucun point d’intérêt\./)).toBeVisible();
  });

  test('un lieu loin du tracé est signalé sans être refusé', async ({ page }) => {
    await openStage(page);
    await page.getByRole('button', { name: 'Ajouter un lieu' }).click();
    const search = page.getByRole('combobox', { name: "Lieu du point d'intérêt" });
    await search.fill('47.3000, 7.12');
    await search.press('Enter');
    await expect(page.getByText(/loin du parcours de cette journée/)).toBeVisible();
    await page.getByRole('button', { name: 'Changer de lieu' }).click();
    await expect(page.getByRole('combobox', { name: "Lieu du point d'intérêt" })).toBeVisible();
    await page.getByRole('list', { name: 'Étapes du voyage' }).getByRole('button', { name: 'Centre de la carte' }).click();
    await expect(page.getByText('Point de la carte').first()).toBeVisible();
    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(poiList(page)).toHaveCount(0);
  });

  test('la recherche le long du trajet s’ouvre depuis la journée', async ({ page }) => {
    await openStage(page);
    await page.getByRole('button', { name: 'Chercher sur le trajet' }).click();
    await expect(page.getByRole('radiogroup', { name: 'Catégorie' })).toBeVisible();
    await page.getByRole('button', { name: 'Chercher sur le trajet' }).click();
    await expect(page.getByRole('radiogroup', { name: 'Catégorie' })).toHaveCount(0);
  });

  test('« Sur la carte » pose le point puis ramène au voyage, détail déplié', async ({ page }) => {
    await openStage(page, { blank: false });
    await page.getByRole('button', { name: 'Ajouter un lieu' }).click();
    await page.getByRole('button', { name: 'Sur la carte' }).click();
    await expect(page.getByRole('status', { name: "Pose d'un point d'intérêt" })).toBeVisible();

    const canvas = page.locator('canvas.maplibregl-canvas');
    const box = (await canvas.boundingBox())!;
    // La carte n'écoute les touchers qu'une fois son style chargé : on retouche tant que la fiche n'est pas ouverte.
    await expect(async () => {
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.55);
      await expect(page.getByRole('region', { name: "Nouveau point d'intérêt" })).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    await page.getByLabel("Nom du point d'intérêt").fill('Fromagerie');
    await page.getByRole('button', { name: 'Ajouter au parcours' }).click();

    await expect(page.getByRole('dialog', { name: /^Voyage/ })).toBeVisible();
    await expect(poiList(page)).toHaveCount(1);
    await expect(poiList(page).first()).toContainText('Fromagerie');
  });
});
