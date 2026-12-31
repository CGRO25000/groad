import { expect, test, type Page } from '@playwright/test';
import { allowRouting, mockRouter } from './support';

// Profils envoyés au faux serveur d'itinéraire : le texte du profil BRouter est le corps de chaque requête POST.
function captureProfiles(page: Page): string[] {
  const profiles: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://brouter.de/') && request.method() === 'POST') profiles.push(request.postData() ?? '');
  });
  return profiles;
}

async function chooseDestination(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
  await page.getByRole('combobox', { name: 'Destination' }).fill('47.2, 7.106');
  await page.getByRole('option').first().click();
}

test.describe('éviter les péages et les autoroutes', () => {
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async ({ page }) => {
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: 47.2, longitude: 7.1, accuracy: 5 });
  });

  test('« Naviguer » : « Sans péages » et « Sans autoroutes » recalculent avec un autre profil', async ({ page }) => {
    await allowRouting(page);
    await mockRouter(page);
    const profiles = captureProfiles(page);
    await chooseDestination(page);

    const sheet = page.getByRole('region', { name: 'Naviguer' });
    const tolls = sheet.getByRole('button', { name: 'Sans péages' });
    const motorways = sheet.getByRole('button', { name: 'Sans autoroutes' });
    await expect(tolls).toHaveAttribute('aria-pressed', 'false');
    await expect(motorways).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => profiles.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(sheet.getByRole('button', { name: 'Démarrer la navigation' })).toBeVisible({ timeout: 30_000 });
    expect(profiles.some((p) => p.includes('toll=yes') || p.includes('ismotorway'))).toBe(false);

    await tolls.click();
    await expect(tolls).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => profiles.some((p) => p.includes('switch toll=yes 30') && !p.includes('ismotorway')), { timeout: 30_000 }).toBe(true);
    await expect(sheet.getByRole('button', { name: 'Démarrer la navigation' })).toBeVisible({ timeout: 30_000 });

    await motorways.click();
    await expect(motorways).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => profiles.some((p) => p.includes('switch toll=yes 30') && p.includes('switch ismotorway 30')), { timeout: 30_000 }).toBe(true);

    // Un vélo n'est pas concerné : les réglages disparaissent.
    await sheet.getByRole('radio', { name: 'Vélo' }).click();
    await expect(sheet.getByRole('group', { name: 'Voies à éviter' })).toHaveCount(0);
  });

  test('« Un maximum de virages » (moto) recalcule avec un profil de petites routes sinueuses', async ({ page }) => {
    await allowRouting(page);
    await mockRouter(page);
    const profiles = captureProfiles(page);
    await chooseDestination(page);

    const sheet = page.getByRole('region', { name: 'Naviguer' });
    const curvy = sheet.getByRole('button', { name: 'Un maximum de virages' });
    await expect(curvy).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet.getByRole('button', { name: 'Démarrer la navigation' })).toBeVisible({ timeout: 30_000 });
    expect(profiles.some((p) => p.includes('curvyfactor'))).toBe(false);

    await curvy.click();
    await expect(curvy).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => profiles.some((p) => p.includes('curvyfactor')), { timeout: 30_000 }).toBe(true);

    // Réservé à la moto : une voiture n'a pas ce réglage.
    await sheet.getByRole('radio', { name: 'Voiture' }).click();
    await expect(sheet.getByRole('button', { name: 'Un maximum de virages' })).toHaveCount(0);
  });

  test('le réglage par défaut des Paramètres est repris par « Naviguer »', async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem('offroad:settings', JSON.stringify({ state: { routingConsent: true, defaultActivity: 'moto', avoidTolls: true }, version: 4 })),
    );
    await mockRouter(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
    const sheet = page.getByRole('region', { name: 'Naviguer' });
    await expect(sheet.getByRole('button', { name: 'Sans péages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByRole('button', { name: 'Sans autoroutes' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('la création de parcours propose les deux options pour un véhicule à moteur', async ({ page }) => {
    await allowRouting(page);
    await mockRouter(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Créer un parcours' }).click();
    const editor = page.getByRole('region', { name: 'Édition du parcours' });
    await expect(editor).toBeVisible();
    const section = editor.getByRole('button', { name: /^Véhicule et terrain/ });
    await expect(section.or(editor.getByRole('switch', { name: 'Éviter les péages' }))).toBeVisible();
    if ((await section.isVisible()) && (await section.getAttribute('aria-expanded')) === 'false') await section.click();

    const tolls = editor.getByRole('switch', { name: 'Éviter les péages' });
    const motorways = editor.getByRole('switch', { name: 'Éviter les autoroutes' });
    await expect(tolls).toHaveAttribute('aria-checked', 'false');
    await tolls.click();
    await expect(tolls).toHaveAttribute('aria-checked', 'true');
    await expect(motorways).toHaveAttribute('aria-checked', 'false');

    const curvy = editor.getByRole('switch', { name: 'Un maximum de virages' });
    await expect(curvy).toHaveAttribute('aria-checked', 'false');
    await curvy.click();
    await expect(curvy).toHaveAttribute('aria-checked', 'true');
    await editor.getByRole('radio', { name: 'Voiture' }).click();
    await expect(editor.getByRole('switch', { name: 'Un maximum de virages' })).toHaveCount(0);
    await editor.getByRole('radio', { name: 'Moto' }).click();
    await expect(editor.getByRole('switch', { name: 'Un maximum de virages' })).toHaveAttribute('aria-checked', 'true');

    await editor.getByRole('radio', { name: 'Vélo' }).click();
    await expect(editor.getByRole('switch', { name: 'Éviter les péages' })).toHaveCount(0);
    await editor.getByRole('radio', { name: 'Moto' }).click();
    await expect(editor.getByRole('switch', { name: 'Éviter les péages' })).toHaveAttribute('aria-checked', 'true');
  });
});
