import { expect, test, type Page } from '@playwright/test';
import { addPlace, addStages, allowRouting, AUTO_PLACES, blankMapData, createTrip, gpxFile, importRoutes, mockRouter, openRoutes, openTrips } from './support';

const MIN = 44;

// Éléments interactifs visibles plus petits que la cible tactile recommandée (hors texte courant et commandes de la bibliothèque de carte).
async function smallTargets(page: Page): Promise<string[]> {
  await page.waitForTimeout(400);
  return page.evaluate((min) => {
    const found: string[] = [];
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const targets = document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]), select, textarea, [role=tab], [role=switch], summary');
    for (const el of targets) {
      if (!visible(el) || el.closest('.maplibregl-ctrl, [aria-hidden="true"], [hidden]')) continue;
      if (el.matches('a[href]') && el.closest('p, li > span, label')) continue;
      let box = el.getBoundingClientRect();
      // Une case à cocher ou une plage dans une étiquette cliquable compte pour la taille de l'étiquette.
      const label = el.closest('label');
      if (label && el.matches('input')) box = label.getBoundingClientRect();
      if (box.width < min - 0.5 || box.height < min - 0.5) {
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? el.tagName;
        found.push(`${el.tagName.toLowerCase()} « ${name} » ${Math.round(box.width)}×${Math.round(box.height)}`);
      }
    }
    return found;
  }, MIN);
}

async function importSample(page: Page): Promise<void> {
  await openRoutes(page);
  await page.locator('input[type=file]').first().setInputFiles(gpxFile());
  await page.getByRole('dialog', { name: 'Importer un parcours' }).getByRole('button', { name: /^Importer \(/ }).click();
  await expect(page.getByText(/importé/)).toBeVisible();
}

test.describe('cibles tactiles (44 px)', () => {
  test.skip(({ isMobile }) => !isMobile, 'Mesuré sur téléphone.');
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Mes parcours' })).toBeVisible();
  });

  test('accueil, paramètres et couches', async ({ page }) => {
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: 'Paramètres' }).click();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await page.getByRole('button', { name: 'Couches cartographiques' }).click();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('liste des parcours, trace importée et son détail', async ({ page }) => {
    await importSample(page);
    await page.getByRole('tab', { name: /Enregistrés/ }).click();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByText('Sortie E2E').first().click();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('garage : fiche d’un véhicule', async ({ page }) => {
    await page.getByRole('button', { name: 'Paramètres' }).click();
    await page.getByRole('button', { name: /Ajouter mon véhicule|Gérer mes véhicules|Actif :/ }).click();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: /Ajouter un véhicule|Nouveau/ }).first().click();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('garage : suggestions, manuel et rappels', async ({ page }) => {
    await page.getByRole('button', { name: 'Paramètres' }).click();
    await page.getByRole('button', { name: /Ajouter mon véhicule|Gérer mes véhicules|Actif :/ }).click();
    const garage = page.getByRole('dialog', { name: 'Mon garage' });
    await garage.getByRole('button', { name: 'Ajouter un véhicule' }).click();
    await garage.getByRole('combobox', { name: 'Marque' }).fill('k');
    await expect(garage.getByRole('option').first()).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await garage.getByRole('button', { name: 'Annuler' }).click();
    await garage.getByRole('button', { name: 'Exemple : Husqvarna FE 350 Enduro' }).click();
    const fiche = page.getByRole('dialog', { name: 'Husqvarna FE 350' });
    for (const tab of ['Manuel', 'Rappels']) {
      await fiche.getByRole('tab', { name: tab }).click();
      await fiche.getByRole('button', { name: /Vidange moteur, filtre/ }).first().click();
      expect(await smallTargets(page), tab).toEqual([]);
    }
  });

  test('voyages : liste, étapes détaillées et chaque onglet', async ({ page }) => {
    test.setTimeout(150_000);
    await importRoutes(page);
    await openTrips(page);
    expect(await smallTargets(page)).toEqual([]);
    await createTrip(page, 'Tour du Jura');
    await addStages(page);
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    expect(await smallTargets(page)).toEqual([]);
    for (const name of ['Réglages', 'Stats', 'Préparer', 'Partager']) {
      await page.getByRole('tab', { name, exact: true }).click();
      expect(await smallTargets(page), name).toEqual([]);
    }
    await page.getByRole('button', { name: 'Retour à la liste' }).click();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('voyage : itinéraire automatique, lieux et proposition', async ({ page }) => {
    test.setTimeout(150_000);
    await allowRouting(page);
    await mockRouter(page);
    await blankMapData(page);
    await page.reload();
    await openTrips(page);
    await createTrip(page, 'Tour auto');
    await page.getByRole('tab', { name: 'Réglages', exact: true }).click();
    await page.getByRole('radio', { name: '3 h' }).click();
    await page.getByRole('tab', { name: 'Étapes', exact: true }).click();
    expect(await smallTargets(page)).toEqual([]);
    for (const place of AUTO_PLACES) await addPlace(page, place);
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: /^Calculer l'itinéraire/ }).click();
    await expect(page.getByRole('heading', { name: 'Proposition' })).toBeVisible({ timeout: 60_000 });
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: /^Créer les \d+ étapes?$/ }).click();
    await expect(page.getByRole('list', { name: 'Étapes du voyage' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('parcours : filtres, pastilles, regroupement et onglet Voyages', async ({ page }) => {
    test.setTimeout(150_000);
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Tour du Jura');
    await addStages(page);
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await openRoutes(page);
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: /^Filtres/ }).click();
    expect(await smallTargets(page)).toEqual([]);
    const min = page.getByLabel(/^Distance min\./);
    await min.fill('2');
    await min.press('Enter');
    await page.getByLabel('Regrouper par').selectOption('month');
    await expect(page.getByRole('list', { name: 'Filtres actifs' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('tab', { name: /^Voyages/ }).click();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('voyage : points d’intérêt d’une journée', async ({ page }) => {
    test.setTimeout(150_000);
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Tour du Jura');
    await addStages(page);
    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: 'Ajouter un lieu' }).click();
    const search = page.getByRole('combobox', { name: "Lieu du point d'intérêt" });
    await search.fill('47.2010, 7.12');
    await expect(page.getByRole('option').first()).toBeVisible();
    await search.press('Enter');
    expect(await smallTargets(page)).toEqual([]);
    await page.getByLabel("Nom du point d'intérêt").fill('Belvédère');
    await page.getByRole('button', { name: /^Ajouter à la journée 1$/ }).click();
    await expect(page.getByRole('list', { name: "Points d'intérêt du jour 1" })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: 'Modifier Belvédère' }).click();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await page.getByRole('tab', { name: 'Préparer', exact: true }).click();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('création de parcours', async ({ page }) => {
    await page.getByRole('button', { name: 'Créer un parcours' }).click();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('enregistrement', async ({ page }) => {
    await page.getByRole('button', { name: 'Enregistrer un parcours' }).click();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('navigation vers une destination', async ({ page }) => {
    await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
    expect(await smallTargets(page)).toEqual([]);
  });
});
