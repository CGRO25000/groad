import { expect, test, type Page } from '@playwright/test';
import { addPlace, allowRouting, AUTO_PLACES, blankMapData, createTrip, mockRouter, openTrips } from './support';

const stagesList = (page: Page) => page.getByRole('list', { name: 'Étapes du voyage' }).locator(':scope > li');
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const calculate = (page: Page) => page.getByRole('button', { name: /^(Calculer l'itinéraire et les journées|Recalculer)$/ });

// Voyage de deux jours : conduite limitée à 3 h par jour (90 km à moto) pour 140 km de route.
async function prepare(page: Page, options: { routing?: boolean } = {}): Promise<void> {
  if (options.routing !== false) await allowRouting(page);
  await mockRouter(page);
  await blankMapData(page);
  await page.goto('/');
  await openTrips(page);
  await createTrip(page, 'Tour auto');
  await tab(page, 'Réglages').click();
  await page.getByRole('radio', { name: '3 h' }).click();
  await page.getByLabel('Premier jour').fill('2026-07-10');
  await page.getByLabel('Premier jour').blur();
  await tab(page, 'Étapes').click();
  for (const place of AUTO_PLACES) await addPlace(page, place);
}

test.describe('itinéraire automatique du voyage', () => {
  test.describe.configure({ timeout: 150_000 });

  test('des lieux saisis à la suite donnent l’itinéraire, les journées, les pauses et les étapes', async ({ page }) => {
    await prepare(page);
    const places = page.getByRole('list', { name: 'Lieux du voyage' }).getByRole('listitem');
    await expect(places.nth(0)).toContainText('Départ');
    await expect(places.nth(2)).toContainText('Arrivée');

    await calculate(page).click();
    await expect(page.getByRole('heading', { name: 'Proposition' })).toBeVisible({ timeout: 60_000 });
    const days = page.getByRole('list', { name: 'Journées proposées' }).locator(':scope > li');
    await expect(days).toHaveCount(2);
    await expect(days.nth(0)).toContainText('Jour 1');
    await expect(days.nth(0)).toContainText('→');
    await expect(days.nth(0)).toContainText(/Départ \d\d:\d\d/);
    await expect(days.nth(0).getByRole('list', { name: 'Pauses du jour 1' })).toBeVisible();
    // Sans lieu trouvé sur la carte, l'hébergement reste à choisir.
    await expect(days.nth(0)).toContainText('Hébergement à trouver');
    await expect(page.getByRole('status').filter({ hasText: /2 jours · .* km/ })).toBeVisible();

    await page.getByRole('button', { name: 'Créer les 2 étapes' }).click();
    await expect(stagesList(page)).toHaveCount(2);
    await expect(stagesList(page).nth(0)).toContainText('Jour 1');
    await expect(stagesList(page).nth(0)).toContainText(/Pause ≈ \d+ min/);
    await expect(stagesList(page).nth(0)).toContainText(/\d\d:\d\d →/);
    await expect(page.getByRole('heading', { name: 'Proposition' })).toHaveCount(0);

    // Le voyage garde ses lieux et ses étapes.
    await page.reload();
    await openTrips(page);
    const card = page.getByRole('list', { name: 'Voyages' }).getByRole('listitem').first();
    await expect(card).toContainText('Tour auto');
    await expect(card).toContainText('2 étapes');
    await card.getByRole('button').first().click();
    await expect(page.getByRole('list', { name: 'Lieux du voyage' }).getByRole('listitem')).toHaveCount(3);
  });

  test('on peut réordonner, imposer une nuit et retirer des lieux', async ({ page }) => {
    await prepare(page);
    const places = page.getByRole('list', { name: 'Lieux du voyage' }).getByRole('listitem');
    const middle = places.nth(1);
    const name = (await middle.locator('span.font-medium').textContent()) ?? '';

    const night = middle.getByRole('button', { name: `Nuit ici à ${name}` });
    await expect(night).toHaveAttribute('aria-pressed', 'false');
    await night.click();
    await expect(night).toHaveAttribute('aria-pressed', 'true');
    await expect(places.nth(0).getByRole('button', { name: /^Nuit ici/ })).toHaveCount(0);
    await expect(places.nth(2).getByRole('button', { name: /^Nuit ici/ })).toHaveCount(0);

    await middle.getByRole('button', { name: `Monter ${name}` }).click();
    await expect(places.nth(0)).toContainText(name);
    await places.nth(0).getByRole('button', { name: `Retirer ${name}` }).click();
    await expect(places).toHaveCount(2);
  });

  test('une proposition est périmée dès que les lieux changent', async ({ page }) => {
    await prepare(page);
    await calculate(page).click();
    await expect(page.getByRole('heading', { name: 'Proposition' })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('button', { name: /^Créer les \d+ étapes?$/ })).toBeEnabled();

    await page.getByRole('list', { name: 'Lieux du voyage' }).getByRole('listitem').nth(2).getByRole('button', { name: /^Retirer/ }).click();
    await expect(page.getByText(/ont changé depuis ce calcul/)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Créer les \d+ étapes?$/ })).toBeDisabled();
    await page.getByRole('button', { name: 'Ignorer' }).click();
    await expect(page.getByRole('heading', { name: 'Proposition' })).toHaveCount(0);
  });

  test('un nouveau calcul remplace les étapes créées et garde leurs notes', async ({ page }) => {
    await prepare(page);
    await calculate(page).click();
    await page.getByRole('button', { name: 'Créer les 2 étapes' }).click();
    await expect(stagesList(page)).toHaveCount(2);

    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    const note = page.getByLabel('Notes de l’étape');
    await note.fill('Faire le plein avant le col');
    await note.blur();
    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    await expect(stagesList(page).nth(0)).toContainText('Faire le plein avant le col');

    // Six heures de conduite par jour : tout tient en une journée.
    await tab(page, 'Réglages').click();
    await page.getByRole('radio', { name: '6 h' }).click();
    await tab(page, 'Étapes').click();
    await calculate(page).click();
    await page.getByRole('button', { name: 'Créer les 1 étape' }).click();
    await expect(stagesList(page)).toHaveCount(1);
    await expect(stagesList(page).nth(0)).toContainText('Faire le plein avant le col');
  });

  test('sans autorisation, le calcul demande d’abord le consentement', async ({ page }) => {
    await prepare(page, { routing: false });
    await expect(calculate(page)).toBeDisabled();
    await page.getByRole('button', { name: "Autoriser le calcul d'itinéraire" }).click();
    await expect(calculate(page)).toBeEnabled();
  });

  test('un itinéraire impossible est expliqué avec les lieux concernés', async ({ page }) => {
    await allowRouting(page);
    await mockRouter(page, { fail: true });
    await blankMapData(page);
    await page.goto('/');
    await openTrips(page);
    await createTrip(page, 'Sans route');
    for (const place of AUTO_PLACES.slice(0, 2)) await addPlace(page, place);
    await calculate(page).click();
    await expect(page.getByRole('alert').filter({ hasText: /Aucun chemin trouvé/ })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('alert')).toContainText('→');
    await expect(page.getByRole('heading', { name: 'Proposition' })).toHaveCount(0);
  });

  test('remplacer des étapes saisies à la main demande confirmation', async ({ page }) => {
    await prepare(page);
    await calculate(page).click();
    await page.getByRole('button', { name: 'Créer les 2 étapes' }).click();
    await expect(stagesList(page)).toHaveCount(2);
    // Une étape ajoutée à la main n'est pas un parcours du calcul : la remplacer se confirme.
    await tab(page, 'Réglages').click();
    await page.getByRole('button', { name: 'Dupliquer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Tour auto (copie)' })).toBeVisible();
    await tab(page, 'Étapes').click();
    // La copie garde les lieux mais pas la liste des parcours du calcul.
    await calculate(page).click();
    let asked = '';
    page.once('dialog', (dialog) => {
      asked = dialog.message();
      void dialog.dismiss();
    });
    await page.getByRole('button', { name: /^Créer les \d+ étapes?$/ }).click();
    await expect.poll(() => asked).toMatch(/Remplacer les 2 étapes actuelles/);
    await expect(stagesList(page)).toHaveCount(2);
  });
});
