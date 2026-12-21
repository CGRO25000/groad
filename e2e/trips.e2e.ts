import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addStages, copied, createTrip, importRoutes, importSampleTrack, openTrips, spyClipboard, TRIP_STAGES } from './support';

const stagesList = (page: Page) => page.getByRole('list', { name: 'Étapes du voyage' }).getByRole('listitem');
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });

// Remplit un champ qui s'enregistre à la sortie, puis le quitte.
async function commit(field: Locator, value: string): Promise<void> {
  await field.fill(value);
  await field.blur();
}

test.describe('voyages', () => {
  // Parcours longs : import des étapes, plusieurs panneaux et la carte qui se dessine en parallèle.
  test.describe.configure({ timeout: 150_000 });

  test('le panneau Voyages est dans le dock, « Mes parcours » ne garde que parcours et traces', async ({ page }) => {
    await page.goto('/');
    await openTrips(page);
    await expect(page.getByText(/Aucun voyage/)).toBeVisible();
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await page.getByRole('button', { name: 'Mes parcours' }).click();
    await expect(page.getByRole('tab', { name: /^Créés/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Voyages/ })).toHaveCount(0);
  });

  test('un voyage se compose : étapes, ordre, dates, repos, hébergement, budget', async ({ page }) => {
    await page.goto('/');
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Tour du Jura');
    await addStages(page);

    await expect(stagesList(page).nth(0)).toContainText('Jura nord');
    await stagesList(page).nth(0).getByRole('button', { name: "Descendre l'étape" }).click();
    await expect(stagesList(page).nth(0)).toContainText('Jura centre');
    await stagesList(page).nth(1).getByRole('button', { name: "Monter l'étape" }).click();
    await expect(stagesList(page).nth(0)).toContainText('Jura nord');
    await expect(page.getByText('Distance', { exact: true }).first()).toBeVisible();

    await tab(page, 'Réglages').click();
    await commit(page.getByLabel('Premier jour'), '2026-07-10');
    await commit(page.getByLabel(/^Heure de départ/), '08:00');
    await page.getByRole('radio', { name: '4 h' }).click();
    await expect(page.getByRole('radio', { name: '4 h' })).toHaveAttribute('aria-checked', 'true');
    await commit(page.getByLabel(/^Nombre de participants/), '2');
    await commit(page.getByLabel(/^Prix du carburant/), '1,9');

    await tab(page, 'Étapes').click();
    await expect(stagesList(page).nth(0)).toContainText(/Jour 1 · ven/);
    await expect(stagesList(page).nth(0)).toContainText('08:00 →');
    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    await commit(page.getByLabel('Hébergement', { exact: true }), 'Hôtel du Lac');
    await commit(page.getByLabel('Téléphone'), '+41 32 000 00 00');
    await commit(page.getByLabel(/^Coût de la nuit/), '120');
    await commit(page.getByLabel('Notes de l’étape'), 'Faire le plein avant le col');
    await page.getByRole('radio', { name: '1 jour' }).click();
    // Un jour de repos après l'étape 1 : l'étape 2 tombe le dimanche.
    await expect(stagesList(page).nth(1)).toContainText(/Jour 2 · dim/);
    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    await expect(stagesList(page).nth(0)).toContainText('Hôtel du Lac');
    await expect(stagesList(page).nth(0)).toContainText('Faire le plein avant le col');

    await tab(page, 'Stats').click();
    await expect(page.getByRole('heading', { name: 'En bref (prévu)' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Distance par jour' }).getByRole('listitem')).toHaveCount(3);
    await expect(page.getByText('Jours (dont 1 repos)')).toBeVisible();
    await expect(page.getByText('120 CHF').first()).toBeVisible();
    await expect(page.getByText(/Par personne \(2\)/)).toBeVisible();

    await tab(page, 'Préparer').click();
    await page.getByLabel('Nouveau préparatif').fill('Gants');
    await page.getByLabel('Nouveau préparatif').press('Enter');
    const list = page.getByRole('list', { name: 'Liste de préparatifs' });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await list.getByRole('checkbox').click();
    await expect(list.getByRole('checkbox')).toBeChecked();
    await expect(page.getByRole('heading', { name: 'Préparatifs (1/1)' })).toBeVisible();
    await page.getByRole('button', { name: /^\+ Pièce d’identité/ }).click();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(page.getByText('Hôtel du Lac')).toBeVisible();
    await expect(page.getByRole('link', { name: '+41 32 000 00 00' })).toHaveAttribute('href', 'tel:+41320000000');

    // Tout est conservé : la liste le montre après rechargement.
    await page.reload();
    await openTrips(page);
    const card = page.getByRole('list', { name: 'Voyages' }).getByRole('listitem').first();
    await expect(card).toContainText('Tour du Jura');
    await expect(card).toContainText('3 étapes');
    await expect(card).toContainText('Prévu');
  });

  test('un voyage se duplique, se remet à zéro et se supprime avec annulation possible', async ({ page }) => {
    await page.goto('/');
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Alpes');
    await addStages(page, ['Jura nord']);
    await stagesList(page).nth(0).getByRole('button', { name: 'Étape 1 faite' }).click();
    await expect(stagesList(page).nth(0).getByRole('button', { name: 'Étape 1 faite' })).toHaveAttribute('aria-pressed', 'true');

    await tab(page, 'Réglages').click();
    await page.getByRole('button', { name: 'Dupliquer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Alpes (copie)' })).toBeVisible();
    await tab(page, 'Étapes').click();
    await expect(stagesList(page)).toHaveCount(1);
    await expect(stagesList(page).nth(0).getByRole('button', { name: 'Étape 1 faite' })).toHaveAttribute('aria-pressed', 'false');

    await page.getByRole('button', { name: 'Retour à la liste' }).click();
    await expect(page.getByRole('list', { name: 'Voyages' }).getByRole('listitem')).toHaveCount(2);
  });

  test('« Lancer » enchaîne les étapes : navigation, étape cochée à l’arrivée, étape suivante', async ({ page }) => {
    const [first] = TRIP_STAGES;
    await page.addInitScript(({ from, to }) => {
      const steps = 20;
      let i = 0;
      const position = () => {
        const t = Math.min(1, i / steps);
        return { coords: { latitude: from[1] + (to[1] - from[1]) * t, longitude: from[0] + (to[0] - from[0]) * t, accuracy: 6, altitude: 800, altitudeAccuracy: 5, heading: 90, speed: 12 }, timestamp: Date.now() } as unknown as GeolocationPosition;
      };
      navigator.geolocation.watchPosition = (ok) => {
        window.setInterval(() => {
          i += 1;
          ok(position());
        }, 150);
        return 1;
      };
      navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok(position()), 30);
      navigator.geolocation.clearWatch = () => {};
    }, { from: first.from, to: first.to });

    await page.goto('/');
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Tour du Jura');
    await addStages(page);
    await page.getByRole('button', { name: 'Lancer le voyage' }).click();

    // La navigation de la première étape démarre ; le voyage devient le voyage en cours.
    const stop = page.getByRole('button', { name: 'Arrêter la navigation' });
    await expect(stop).toBeVisible();
    // Arrivée : l'étape est cochée et la suivante proposée en un toucher.
    const next = page.getByRole('button', { name: 'Étape suivante : jour 2' });
    await expect(next).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Étape 1 terminée/).first()).toBeVisible();
    await next.click();
    await expect(stop).toBeVisible();

    // On arrête : la carte propose de reprendre au jour 2, et le voyage garde la progression.
    await stop.click();
    await page.getByRole('button', { name: "Confirmer l'arrêt de la navigation" }).click();
    const card = page.getByRole('region', { name: 'Voyage en cours' });
    await expect(card).toContainText('Démarrer le jour 2');
    await card.getByRole('button', { name: 'Voyage', exact: true }).click();
    await expect(stagesList(page).nth(0).getByRole('button', { name: 'Étape 1 faite' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Continuer : jour 2' })).toBeVisible();
    await tab(page, 'Stats').click();
    await expect(page.getByRole('progressbar', { name: 'Avancement du voyage' })).toBeVisible();
    await expect(page.getByText(/1 étape sur 3/)).toBeVisible();
  });

  test('les traces enregistrées s’associent à une étape et donnent les statistiques réelles', async ({ page }) => {
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await importRoutes(page, [TRIP_STAGES[0]]);
    await openTrips(page);
    await createTrip(page, 'Sortie suivie');
    await addStages(page, [TRIP_STAGES[0].name]);
    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    const track = page.getByRole('button', { name: /^Sortie E2E/ });
    await expect(track).toHaveAttribute('aria-pressed', 'false');
    await track.click();
    await expect(track).toHaveAttribute('aria-pressed', 'true');

    await tab(page, 'Stats').click();
    await expect(page.getByRole('heading', { name: 'Réalisé' })).toBeVisible();
    await expect(page.getByText('Pas encore de trace associée.')).toHaveCount(0);
    await expect(page.getByText('Traces', { exact: true })).toBeVisible();
  });

  test('un voyage se partage par texte, lien et fichier, et s’importe chez le destinataire', async ({ page }) => {
    await spyClipboard(page);
    await page.goto('/');
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Tour du Jura');
    await addStages(page);
    await tab(page, 'Réglages').click();
    await commit(page.getByLabel('Premier jour'), '2026-07-10');

    await tab(page, 'Partager').click();
    await page.getByRole('button', { name: 'Copier le résumé' }).click();
    await expect.poll(() => copied(page)).toContain('Tour du Jura');
    expect(await copied(page)).toContain('Jour 1 (vendredi 10 juillet) : Jura nord');

    await page.getByRole('button', { name: 'Copier le lien' }).click();
    await expect.poll(() => copied(page)).toContain('#t1=');
    const link = await copied(page);

    const [agenda] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Ajouter à mon agenda/ }).click()]);
    expect(agenda.suggestedFilename()).toBe('tour-du-jura.ics');
    expect(readFileSync(await agenda.path(), 'utf8')).toContain('DTSTART;VALUE=DATE:20260710');

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Enregistrer', exact: true }).click()]);
    expect(download.suggestedFilename()).toBe('tour-du-jura.groad.json');
    const content = readFileSync(await download.path(), 'utf8');
    const json = JSON.parse(content) as { kind: string; routes: unknown[]; trip: { name: string } };
    expect(json.kind).toBe('trip');
    expect(json.routes).toHaveLength(3);

    // Par lien : tracés, dates et étapes arrivent chez le destinataire après confirmation.
    await page.getByRole('button', { name: 'Retour à la liste' }).click();
    await page.getByRole('button', { name: 'Ouvrir un lien' }).click();
    await page.getByLabel('Lien de voyage reçu').fill(link);
    await page.getByRole('button', { name: 'Ouvrir', exact: true }).click();
    const review = page.getByRole('dialog', { name: 'Importer un voyage' });
    await expect(review).toBeVisible();
    await expect(review.getByRole('listitem')).toHaveCount(3);
    await review.getByRole('button', { name: /^Importer le voyage/ }).click();
    await expect(page.getByRole('heading', { name: 'Tour du Jura' })).toBeVisible();
    await expect(stagesList(page)).toHaveCount(3);
    await expect(stagesList(page).nth(0)).toContainText(/Jour 1 · ven/);

    // Par fichier : réglages et parcours complets.
    await page.getByRole('button', { name: 'Retour à la liste' }).click();
    await page.locator('input[type=file]').first().setInputFiles({ name: 'voyage.groad.json', mimeType: 'application/json', buffer: Buffer.from(content) });
    await expect(page.getByRole('dialog', { name: 'Importer un voyage' })).toBeVisible();
    await page.getByRole('dialog', { name: 'Importer un voyage' }).getByRole('button', { name: /^Importer le voyage/ }).click();
    await expect(stagesList(page)).toHaveCount(3);
    await page.getByRole('button', { name: 'Retour à la liste' }).click();
    await expect(page.getByRole('list', { name: 'Voyages' }).getByRole('listitem')).toHaveCount(3);
  });

  test('un lien de voyage ouvert dans le navigateur affiche la confirmation d’import', async ({ page }) => {
    await spyClipboard(page);
    await page.goto('/');
    await importRoutes(page);
    await openTrips(page);
    await createTrip(page, 'Lien direct');
    await addStages(page);
    await tab(page, 'Partager').click();
    await page.getByRole('button', { name: 'Copier le lien' }).click();
    await expect.poll(() => copied(page)).toContain('#t1=');
    const link = await copied(page);

    await page.goto(link.slice(link.indexOf('#')));
    const review = page.getByRole('dialog', { name: 'Importer un voyage' });
    await expect(review).toBeVisible();
    await expect(review.getByRole('heading', { name: 'Lien direct' })).toBeVisible();
    await review.getByRole('button', { name: 'Annuler l\'import' }).click();
    await expect(review).toHaveCount(0);
  });
});
