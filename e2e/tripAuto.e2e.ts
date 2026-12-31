import { expect, test, type Page } from '@playwright/test';
import { addPlace, allowRouting, AUTO_PLACES, blankMapData, createTrip, mockRouter, openTrips } from './support';

const stagesList = (page: Page) => page.getByRole('list', { name: 'Étapes du voyage' }).locator(':scope > li');
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const calculate = (page: Page) => page.getByRole('button', { name: /^(Calculer l'itinéraire et les étapes|Recalculer)$/ });
const section = (page: Page) => page.getByRole('region', { name: 'Itinéraire automatique' });

// Voyage de deux jours : conduite limitée à 3 h par jour (90 km à moto) pour 140 km de route.
async function prepare(page: Page, options: { routing?: boolean; places?: string[] } = {}): Promise<void> {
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
  for (const place of options.places ?? AUTO_PLACES) await addPlace(page, place);
}

// Adresses de calcul reçues par le serveur d'itinéraire simulé.
function recordRouter(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://brouter.de/brouter?')) urls.push(decodeURIComponent(request.url()));
  });
  return urls;
}

test.describe('itinéraire automatique du voyage', () => {
  test.describe.configure({ timeout: 150_000 });

  test('un seul bouton calcule l’itinéraire, les journées, les pauses et crée les étapes', async ({ page }) => {
    await prepare(page);
    const places = page.getByRole('list', { name: 'Lieux du voyage' }).getByRole('listitem');
    await expect(places.nth(0)).toContainText('Départ');
    await expect(places.nth(2)).toContainText('Arrivée');

    await calculate(page).click();
    // Pas de proposition à valider : les étapes se créent d'elles-mêmes.
    await expect(stagesList(page)).toHaveCount(2, { timeout: 60_000 });
    await expect(page.getByRole('heading', { name: 'Proposition' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Créer les \d+ étapes?$/ })).toHaveCount(0);
    await expect(stagesList(page).nth(0)).toContainText('Jour 1');
    await expect(stagesList(page).nth(0)).toContainText(/arrêt \d+ min/);
    await expect(stagesList(page).nth(0)).toContainText(/\d\d:\d\d →/);
    await expect(stagesList(page).nth(0).getByRole('list', { name: 'Sous-étapes du jour 1' })).toBeVisible();

    // Le voyage garde ses lieux et ses étapes ; l'encadré se replie une fois les étapes créées.
    await page.reload();
    await openTrips(page);
    const card = page.getByRole('list', { name: 'Voyages' }).getByRole('listitem').first();
    await expect(card).toContainText('Tour auto');
    await expect(card).toContainText('2 étapes');
    await card.getByRole('button').first().click();
    const header = section(page).getByRole('button', { name: /^Itinéraire automatique/ });
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await header.click();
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

  test('un lieu ajouté à une étape devient une sous-étape et le trajet est recalculé pour y passer', async ({ page }) => {
    const urls = recordRouter(page);
    await prepare(page);
    await calculate(page).click();
    await expect(stagesList(page)).toHaveCount(2, { timeout: 60_000 });
    const before = urls.length;

    const first = stagesList(page).nth(0);
    await first.getByRole('button', { name: 'Ajouter un lieu' }).click();
    const search = page.getByRole('combobox', { name: "Lieu à ajouter à l'étape" });
    await search.fill('46.9100, 7.5500');
    await expect(page.getByRole('option').first()).toBeVisible();
    await search.press('Enter');
    await page.getByRole('combobox', { name: 'Type de lieu' }).selectOption('view');
    await page.getByLabel('Nom du lieu').fill('Belvédère du Jura');
    await page.getByRole('button', { name: 'Ajouter à l’étape' }).click();

    const steps = first.getByRole('list', { name: 'Sous-étapes du jour 1' });
    await expect(steps).toContainText('Belvédère du Jura');
    await expect(steps).toContainText('Point de vue');
    // Le trajet est recalculé tout seul, en passant par le point (au lieu de le laisser à côté).
    await expect.poll(() => urls.slice(before).some((u) => u.includes('46.91,7.55') || u.includes('7.55,46.91')), { timeout: 60_000 }).toBe(true);
    await expect(stagesList(page)).toHaveCount(2);
    await expect(steps).toContainText('Belvédère du Jura');
  });

  test('une sous-étape se déplace dans la liste et se supprime ; le trajet suit', async ({ page }) => {
    const urls = recordRouter(page);
    await prepare(page);
    await calculate(page).click();
    await expect(stagesList(page)).toHaveCount(2, { timeout: 60_000 });

    const first = stagesList(page).nth(0);
    for (const [label, point] of [['Cascade', '47.0000, 7.4000'], ['Fromagerie', '46.8500, 7.6000']] as const) {
      await first.getByRole('button', { name: 'Ajouter un lieu' }).click();
      const search = page.getByRole('combobox', { name: "Lieu à ajouter à l'étape" });
      await search.fill(point);
      await expect(page.getByRole('option').first()).toBeVisible();
      await search.press('Enter');
      await page.getByLabel('Nom du lieu').fill(label);
      await page.getByRole('button', { name: 'Ajouter à l’étape' }).click();
      await expect(first.getByRole('list', { name: 'Sous-étapes du jour 1' })).toContainText(label);
    }
    const steps = first.getByRole('list', { name: 'Sous-étapes du jour 1' });
    // Le lieu du milieu saisi au départ est aussi une sous-étape de ce jour : on ne suit que les deux nouveaux.
    const names = async () => (await steps.locator('li span.font-medium').allTextContents()).filter((n) => n === 'Cascade' || n === 'Fromagerie');
    await expect.poll(names).toEqual(['Cascade', 'Fromagerie']);

    // Entre les deux lieux se trouve la pause proposée, elle aussi une sous-étape : on monte donc deux fois.
    const up = steps.getByRole('button', { name: 'Monter Fromagerie (étape)' });
    await up.click();
    await expect.poll(names).toEqual(['Cascade', 'Fromagerie']);
    await up.click();
    await expect.poll(names).toEqual(['Fromagerie', 'Cascade']);

    const before = urls.length;
    await steps.getByRole('button', { name: 'Retirer Fromagerie du jour 1' }).click();
    await expect.poll(names).toEqual(['Cascade']);
    await expect.poll(() => urls.length, { timeout: 60_000 }).toBeGreaterThan(before);
    await expect(stagesList(page)).toHaveCount(2);
  });

  test('une pause proposée est une sous-étape que l’on modifie, et que le recalcul garde', async ({ page }) => {
    await prepare(page);
    await calculate(page).click();
    await expect(stagesList(page)).toHaveCount(2, { timeout: 60_000 });

    const steps = stagesList(page).nth(0).getByRole('list', { name: 'Sous-étapes du jour 1' });
    await steps.getByRole('button', { name: /^Modifier Pause/ }).first().click();
    await page.getByLabel('Nom de la sous-étape').fill('Chez Marcel');
    await page.getByRole('combobox', { name: 'Catégorie' }).selectOption('food');
    await page.getByLabel('Note', { exact: true }).fill('Fermé le lundi');
    await page.getByLabel(/^Durée de l’arrêt/).fill('50');
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(steps).toContainText('Chez Marcel');
    await expect(steps).toContainText('Restaurant');
    await expect(steps).toContainText('Fermé le lundi');
    await expect(steps).toContainText('arrêt 50 min');
    await expect(stagesList(page)).toHaveCount(2);

    // Une sous-étape modifiée est conservée quand on change les réglages et que tout est recalculé.
    await tab(page, 'Réglages').click();
    await page.getByRole('radio', { name: '6 h' }).click();
    await tab(page, 'Étapes').click();
    await expect(stagesList(page)).toHaveCount(1, { timeout: 60_000 });
    await expect(stagesList(page).nth(0).getByRole('list', { name: 'Sous-étapes du jour 1' })).toContainText('Chez Marcel');

    // Elle reste après rechargement.
    await page.reload();
    await openTrips(page);
    await page.getByRole('list', { name: 'Voyages' }).getByRole('listitem').first().getByRole('button').first().click();
    await expect(stagesList(page).nth(0).getByRole('list', { name: 'Sous-étapes du jour 1' })).toContainText('Fermé le lundi');
  });

  test('une sous-étape proposée se retire ; le trajet est recalculé sans elle', async ({ page }) => {
    await prepare(page);
    await calculate(page).click();
    await expect(stagesList(page)).toHaveCount(2, { timeout: 60_000 });

    const steps = stagesList(page).nth(0).getByRole('list', { name: 'Sous-étapes du jour 1' });
    const pause = steps.getByRole('button', { name: /^Retirer Pause.* du jour 1$/ });
    const before = await pause.count();
    expect(before).toBeGreaterThan(0);
    await pause.first().click();
    await expect(pause).toHaveCount(before - 1);
    await expect(stagesList(page)).toHaveCount(2);
  });

  test('« Un maximum de virages » est envoyé au calcul de l’itinéraire (moto)', async ({ page }) => {
    const profiles: string[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith('https://brouter.de/') && request.method() === 'POST') profiles.push(request.postData() ?? '');
    });
    await prepare(page);
    const curvy = section(page).getByRole('button', { name: 'Un maximum de virages' });
    await expect(curvy).toHaveAttribute('aria-pressed', 'false');
    await curvy.click();
    await expect(curvy).toHaveAttribute('aria-pressed', 'true');
    await calculate(page).click();
    await expect(stagesList(page)).toHaveCount(2, { timeout: 60_000 });
    expect(profiles.some((p) => p.includes('curvyfactor'))).toBe(true);
  });

  test('« Sans repasser » est activé par défaut et se désactive', async ({ page }) => {
    await prepare(page);
    const option = section(page).getByRole('button', { name: 'Sans repasser', exact: true });
    await expect(option).toHaveAttribute('aria-pressed', 'true');
    await option.click();
    await expect(option).toHaveAttribute('aria-pressed', 'false');
    await page.reload();
    await openTrips(page);
    await page.getByRole('list', { name: 'Voyages' }).getByRole('listitem').first().getByRole('button').first().click();
    await expect(section(page).getByRole('button', { name: 'Sans repasser', exact: true })).toHaveAttribute('aria-pressed', 'false');
  });

  test('un aller-retour est recalculé pour éviter la route de l’aller', async ({ page }) => {
    const urls = recordRouter(page);
    await prepare(page, { places: [AUTO_PLACES[0], AUTO_PLACES[1], AUTO_PLACES[0]] });
    await calculate(page).click();
    await expect(stagesList(page).first()).toBeVisible({ timeout: 60_000 });
    // Le retour reprend la route de l'aller : il est redemandé au serveur avec des zones à contourner.
    await expect.poll(() => urls.some((u) => u.includes('&nogos=')), { timeout: 30_000 }).toBe(true);
    // Le serveur simulé n'a pas d'autre route : le passage en double est signalé.
    await expect(page.getByText(/passage en double sur ≈ \d+ km/)).toBeVisible();
  });

  test('sans l’option « Sans repasser », aucune zone n’est interdite au trajet', async ({ page }) => {
    const urls = recordRouter(page);
    await prepare(page, { places: [AUTO_PLACES[0], AUTO_PLACES[1], AUTO_PLACES[0]] });
    await section(page).getByRole('button', { name: 'Sans repasser', exact: true }).click();
    await calculate(page).click();
    await expect(stagesList(page).first()).toBeVisible({ timeout: 60_000 });
    expect(urls).toHaveLength(2);
    expect(urls.some((u) => u.includes('&nogos='))).toBe(false);
  });

  test('un changement de réglage recalcule les étapes tout seul et garde leurs notes', async ({ page }) => {
    await prepare(page);
    await calculate(page).click();
    await expect(stagesList(page)).toHaveCount(2, { timeout: 60_000 });

    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    const note = page.getByLabel('Notes de l’étape');
    await note.fill('Faire le plein avant le col');
    await note.blur();
    await page.getByRole('button', { name: "Détails de l'étape 1" }).click();
    await expect(stagesList(page).nth(0)).toContainText('Faire le plein avant le col');

    // Six heures de conduite par jour : tout tient en une journée, sans rien valider.
    await tab(page, 'Réglages').click();
    await page.getByRole('radio', { name: '6 h' }).click();
    await tab(page, 'Étapes').click();
    await expect(stagesList(page)).toHaveCount(1, { timeout: 60_000 });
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
    await expect(stagesList(page)).toHaveCount(0);
  });

  test('remplacer des étapes saisies à la main demande confirmation', async ({ page }) => {
    await prepare(page);
    await calculate(page).click();
    await expect(stagesList(page)).toHaveCount(2, { timeout: 60_000 });
    // Une étape ajoutée à la main n'est pas un parcours du calcul : la remplacer se confirme.
    await tab(page, 'Réglages').click();
    await page.getByRole('button', { name: 'Dupliquer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Tour auto (copie)' })).toBeVisible();
    await tab(page, 'Étapes').click();
    // La copie garde les lieux mais pas la liste des parcours du calcul.
    let asked = '';
    page.once('dialog', (dialog) => {
      asked = dialog.message();
      void dialog.dismiss();
    });
    await calculate(page).click();
    await expect.poll(() => asked).toMatch(/Remplacer les 2 étapes actuelles/);
    await expect(stagesList(page)).toHaveCount(2);
  });
});
