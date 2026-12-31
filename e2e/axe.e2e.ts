import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addPlace, addStages, allowRouting, AUTO_PLACES, blankMapData, createTrip, gpxFile, importRoutes, mockForecast, mockPlaces, mockRouter, openRoutes, openTrips, terrariumTile, TRIP_STAGES } from './support';

const THEMES = ['light', 'dark', 'night'] as const;

// Contrastes (WCAG AA), rôles et noms ARIA des écrans, dans chacun des trois thèmes. Les commandes de la bibliothèque de carte sont exclues.
async function violations(page: Page): Promise<string[]> {
  // Les panneaux se chargent puis apparaissent en fondu : mesurer en cours de route donnerait de faux contrastes.
  await page.waitForTimeout(600);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'));
  await page.waitForTimeout(150);
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .exclude('.maplibregl-ctrl, .maplibregl-canvas')
    .analyze();
  return result.violations.map((v) => `${v.id} (${v.impact}) : ${v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} — ${(n.failureSummary ?? '').split('\n')[1] ?? ''}`).join(' | ')}`);
}

for (const theme of THEMES) {
  test.describe(`accessibilité, thème ${theme}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem('offroad:settings', JSON.stringify({ state: { theme: value }, version: 2 })), theme);
      await page.goto('/');
      await expect(page.getByRole('button', { name: 'Mes parcours' })).toBeVisible();
    });

    test('accueil', async ({ page }) => {
      expect(await violations(page)).toEqual([]);
    });

    test('paramètres et couches', async ({ page }) => {
      await page.getByRole('button', { name: 'Paramètres' }).click();
      await expect(page.getByRole('dialog', { name: 'Paramètres' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByRole('button', { name: 'Fermer', exact: true }).click();
      await page.getByRole('button', { name: 'Couches cartographiques' }).click();
      await expect(page.getByRole('dialog', { name: /Couches/ })).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('outils, coordonnées et statistiques', async ({ page }) => {
      await page.getByRole('button', { name: 'Outils', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Outils' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Statistiques/ }).click();
      await expect(page.getByRole('dialog', { name: 'Statistiques et entretien' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByRole('button', { name: 'Fermer', exact: true }).click();
      await page.getByRole('button', { name: 'Outils', exact: true }).click();
      await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Coordonnées/ }).click();
      const coords = page.getByRole('dialog', { name: 'Coordonnées' });
      await expect(coords).toBeVisible();
      await coords.getByLabel('Coordonnées à chercher').fill('46.9511, 7.4386');
      await expect(coords.getByRole('button', { name: 'Voir sur la carte' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('aide et suggestions', async ({ page }) => {
      await page.getByRole('button', { name: 'Outils', exact: true }).click();
      await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Aide/ }).click();
      const help = page.getByRole('dialog', { name: 'Aide' });
      await expect(help).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await help.getByRole('list', { name: "Sujets d'aide" }).getByRole('button').first().click();
      expect(await violations(page)).toEqual([]);
      await help.getByRole('button', { name: /^Proposer une amélioration/ }).click();
      const feedback = page.getByRole('dialog', { name: 'Proposer une amélioration' });
      await expect(feedback).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await feedback.getByRole('textbox', { name: /Votre message/ }).fill('Une suggestion pour vérifier les contrastes de la liste.');
      await feedback.getByRole('button', { name: 'Enregistrer sur cet appareil' }).click();
      await expect(feedback.getByRole('list', { name: 'Mes suggestions' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('survol 3D : informations du trajet et détails', async ({ page }) => {
      await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: terrariumTile() }));
      await mockPlaces(page, [{ name: 'Villecoin', cls: 'village', lng: 7.1146, lat: 47.209 }]);
      await openRoutes(page);
      await page.locator('input[type=file]').first().setInputFiles(gpxFile());
      await page.getByRole('dialog', { name: 'Importer un parcours' }).getByRole('button', { name: /^Importer \(/ }).click();
      await expect(page.getByText(/importé/)).toBeVisible();
      await page.getByRole('tab', { name: /Enregistrés/ }).click();
      await page.getByText('Sortie E2E').first().click();
      await page.getByRole('button', { name: 'Survol 3D accéléré' }).click();
      const hud = page.getByRole('region', { name: 'Informations du trajet' });
      await expect(hud.getByText('Villecoin')).toBeVisible({ timeout: 30_000 });
      await expect(hud).toContainText(/Pente/, { timeout: 30_000 });
      const bar = page.getByRole('region', { name: 'Survol 3D' });
      await bar.getByRole('button', { name: 'Pause' }).click();
      expect(await violations(page)).toEqual([]);
      await bar.getByRole('button', { name: 'Détails du trajet' }).click();
      await expect(bar.getByRole('list', { name: 'Jalons du trajet' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('garage : formulaire, vue 3D, manuel et rappels', async ({ page }) => {
      await page.getByRole('button', { name: 'Paramètres' }).click();
      await page.getByRole('button', { name: /Ajouter mon véhicule|Gérer mes véhicules|Actif :/ }).click();
      const garage = page.getByRole('dialog', { name: 'Mon garage' });
      await garage.getByRole('button', { name: 'Ajouter un véhicule' }).click();
      await garage.getByRole('radiogroup', { name: 'Type de véhicule' }).getByRole('radio', { name: 'Moto' }).click();
      await garage.getByRole('combobox', { name: 'Marque' }).fill('hus');
      await expect(garage.getByRole('option', { name: 'Husqvarna' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await garage.getByRole('button', { name: 'Annuler' }).click();
      await garage.getByRole('button', { name: 'Exemple : Husqvarna FE 350 Enduro' }).click();
      const fiche = page.getByRole('dialog', { name: 'Husqvarna FE 350' });
      await expect(fiche.getByTestId('vehicle-3d')).toBeVisible({ timeout: 30_000 });
      await fiche.getByRole('group', { name: 'Organes à entretenir' }).getByRole('button', { name: /^Chaîne/ }).click();
      await expect(fiche.getByText('Instructions')).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await fiche.getByRole('tab', { name: 'Manuel' }).click();
      await fiche.getByRole('searchbox', { name: 'Rechercher dans le manuel' }).fill('vidange');
      await fiche.getByRole('button', { name: /Vidange moteur, filtre/ }).click();
      expect(await violations(page)).toEqual([]);
      await fiche.getByRole('tab', { name: 'Rappels' }).click();
      expect(await violations(page)).toEqual([]);
    });

    test('mesure et inclinomètre', async ({ page }) => {
      await page.getByRole('button', { name: 'Outils', exact: true }).click();
      await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Mesurer/ }).click();
      await expect(page.getByRole('region', { name: 'Mesure sur la carte' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByRole('button', { name: 'Terminer la mesure' }).click();
      await page.getByRole('button', { name: 'Outils', exact: true }).click();
      await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Inclinomètre/ }).click();
      await expect(page.getByRole('region', { name: 'Inclinomètre et boussole' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('voyages : liste, étapes détaillées et chaque onglet', async ({ page }) => {
      test.setTimeout(150_000);
      await importRoutes(page);
      await openTrips(page);
      expect(await violations(page)).toEqual([]);
      await createTrip(page, 'Tour du Jura');
      await addStages(page);
      await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
      expect(await violations(page)).toEqual([]);
      for (const name of ['Réglages', 'Stats', 'Préparer', 'Partager']) {
        await page.getByRole('tab', { name, exact: true }).click();
        expect(await violations(page), name).toEqual([]);
      }
      await page.getByRole('button', { name: 'Partager ou exporter' }).click();
      const share = page.getByRole('dialog', { name: /^Partager/ });
      await expect(share).toBeVisible();
      expect(await violations(page), 'fenêtre de partage').toEqual([]);
      await share.getByRole('button', { name: 'Fermer' }).click();
      await page.getByRole('button', { name: 'Retour à la liste' }).click();
      expect(await violations(page)).toEqual([]);
    });

    test('voyage : itinéraire automatique, lieux et sous-étapes', async ({ page }) => {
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
      expect(await violations(page)).toEqual([]);
      for (const place of AUTO_PLACES) await addPlace(page, place);
      expect(await violations(page)).toEqual([]);
      await page.getByRole('button', { name: /^Calculer l'itinéraire/ }).click();
      await expect(page.getByRole('list', { name: 'Sous-étapes du jour 1' })).toBeVisible({ timeout: 60_000 });
      expect(await violations(page)).toEqual([]);
      await page.getByRole('list', { name: 'Étapes du voyage' }).getByRole('button', { name: 'Ajouter un lieu' }).first().click();
      expect(await violations(page)).toEqual([]);
    });

    test('météo en direct le long du trajet', async ({ page }) => {
      test.setTimeout(90_000);
      await mockForecast(page);
      await importRoutes(page, TRIP_STAGES.slice(0, 1));
      await openRoutes(page);
      await page.getByText('Jura nord').first().click();
      await page.getByRole('button', { name: 'Autoriser la météo en ligne' }).click();
      await page.getByRole('button', { name: 'Voir la météo sur le parcours' }).click();
      const player = page.getByRole('group', { name: 'Animation de la météo sur le trajet' });
      await expect(player).toBeVisible();
      await player.scrollIntoViewIfNeeded();
      const slider = player.getByRole('slider', { name: 'Position sur le trajet' });
      await slider.focus();
      await slider.press('Home');
      expect(await violations(page), 'ciel dégagé').toEqual([]);
      await slider.press('End');
      expect(await violations(page), 'pluie').toEqual([]);
    });

    test('création de parcours : section des points d’intérêt', async ({ page }) => {
      await page.getByRole('button', { name: 'Créer un parcours' }).click();
      await expect(page.getByRole('region', { name: "Points d'intérêt" })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByRole('button', { name: 'Chercher des lieux' }).click();
      await expect(page.getByRole('radiogroup', { name: 'Catégorie' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('parcours : filtres, pastilles, regroupement et onglet Voyages', async ({ page }) => {
      test.setTimeout(150_000);
      await importRoutes(page);
      await openTrips(page);
      await createTrip(page, 'Tour du Jura');
      await addStages(page);
      await page.getByRole('button', { name: 'Fermer', exact: true }).click();
      await openRoutes(page);
      await page.getByRole('button', { name: /^Filtres/ }).click();
      const min = page.getByLabel(/^Distance min\./);
      await min.fill('2');
      await min.press('Enter');
      await page.getByLabel('Regrouper par').selectOption('month');
      await expect(page.getByRole('list', { name: 'Filtres actifs' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByRole('tab', { name: /^Voyages/ }).click();
      await expect(page.getByRole('region', { name: 'Voyage Tour du Jura' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('voyage : points d’intérêt d’une journée', async ({ page }) => {
      test.setTimeout(150_000);
      await importRoutes(page);
      await openTrips(page);
      await createTrip(page, 'Tour du Jura');
      await addStages(page);
      await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
      expect(await violations(page)).toEqual([]);
      await page.getByRole('button', { name: 'Ajouter un lieu' }).click();
      const search = page.getByRole('combobox', { name: "Lieu du point d'intérêt" });
      await search.fill('47.2010, 7.12');
      await expect(page.getByRole('option').first()).toBeVisible();
      await search.press('Enter');
      expect(await violations(page)).toEqual([]);
      await page.getByLabel("Nom du point d'intérêt").fill('Belvédère');
      await page.getByRole('button', { name: /^Ajouter à la journée 1$/ }).click();
      await expect(page.getByRole('list', { name: "Points d'intérêt du jour 1" })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByRole('button', { name: 'Modifier Belvédère' }).click();
      expect(await violations(page)).toEqual([]);
      await page.getByRole('button', { name: 'Annuler', exact: true }).click();
      await page.getByRole('tab', { name: 'Préparer', exact: true }).click();
      expect(await violations(page)).toEqual([]);
    });

    test('mes parcours, vide puis avec une trace et son détail', async ({ page }) => {
      await openRoutes(page);
      expect(await violations(page)).toEqual([]);
      await page.locator('input[type=file]').first().setInputFiles(gpxFile());
      await page.getByRole('dialog', { name: 'Importer un parcours' }).getByRole('button', { name: /^Importer \(/ }).click();
      await expect(page.getByText(/importé/)).toBeVisible();
      await page.getByRole('tab', { name: /Enregistrés/ }).click();
      expect(await violations(page)).toEqual([]);
      await page.getByText('Sortie E2E').first().click();
      expect(await violations(page)).toEqual([]);
    });
  });
}
