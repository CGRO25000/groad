import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createProfileViaUi, trackProblems } from './support';

// Ces tests partent d'un navigateur vierge : aucun profil, donc l'écran de connexion.
test.use({ storageState: { cookies: [], origins: [] } });

// Chaque création de profil recharge la carte (WebGL logiciel en CI) : les scénarios à plusieurs profils dépassent vite 60 s quand les workers se partagent la machine.
test.describe.configure({ timeout: 120_000 });

const map = (page: Page) => page.locator('canvas.maplibregl-canvas');
const openSettings = (page: Page) => page.getByRole('button', { name: 'Paramètres' }).click();
const settings = (page: Page) => page.getByRole('dialog', { name: 'Paramètres' });

async function signOut(page: Page): Promise<void> {
  if (!(await settings(page).isVisible())) await openSettings(page);
  await settings(page).getByRole('button', { name: /Se déconnecter/ }).click();
  await expect(page.getByRole('heading', { name: 'Qui prend la route ?' })).toBeVisible();
}

test.describe('connexion et profils', () => {
  test('premier lancement : connexion, assistant, carte, puis session conservée', async ({ page }) => {
    const problems = trackProblems(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Groad', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bienvenue' })).toBeVisible();
    // Sans identifiant client Google configuré, le bouton Google n'est pas proposé.
    await expect(page.getByTestId('google-button')).toHaveCount(0);
    await expect(map(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Créer mon profil' }).click();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByRole('alert')).toContainText('Indiquez votre prénom');

    await page.getByLabel('Votre nom').fill('Camille');
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByRole('heading', { name: "D'où venez-vous ?" })).toBeVisible();
    // Le pays est proposé d'après la langue du navigateur (anglais américain dans ces tests) : on le corrige.
    await expect(page.getByLabel("Pays d'origine")).toHaveValue('US');
    await expect(page.getByText('911', { exact: true })).toBeVisible();
    await page.getByLabel("Pays d'origine").selectOption('CH');
    await expect(page.getByText('Rega, secours aérien (Suisse)')).toBeVisible();
    await expect(page.getByText('Devise des budgets de voyage : CHF')).toBeVisible();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByRole('heading', { name: 'Comment roulez-vous ?' })).toBeVisible();
    await page.getByRole('radio', { name: 'Moto' }).click();
    await page.getByRole('combobox', { name: 'Marque' }).fill('KTM');
    await page.getByRole('combobox', { name: 'Modèle' }).fill('790 Adventure');
    await page.getByLabel(/^Nom du véhicule/).fill('Ma KTM');
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByRole('heading', { name: 'En navigation' })).toBeVisible();
    // Toutes les options de navigation sont proposées dès l'accueil.
    for (const label of ['Annonces vocales', 'Vibrations', 'Écran toujours allumé', 'Vue 3D', 'Alertes de passages difficiles', 'Tableau de bord', 'Mode gants / véhicule']) await expect(page.getByRole('switch', { name: label })).toBeVisible();
    await page.getByRole('switch', { name: 'Annonces vocales' }).click();
    await page.getByRole('radio', { name: 'Automatique' }).click();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByRole('heading', { name: 'Vos données, vos choix' })).toBeVisible();
    await page.getByRole('switch', { name: /Itinéraire automatique/ }).click();
    await page.getByRole('button', { name: 'Terminer' }).click();

    await expect(map(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Bienvenue sur Groad')).toBeVisible();
    await openSettings(page);
    await expect(settings(page).getByText('Camille', { exact: true })).toBeVisible();
    await expect(settings(page).getByRole('switch', { name: /Calcul d'itinéraire en ligne/ })).toBeChecked();
    await expect(settings(page).getByRole('switch', { name: /Recherche d'adresse/ })).not.toBeChecked();
    await expect(settings(page).getByRole('switch', { name: 'Annonces vocales' })).toBeChecked();
    await expect(settings(page).getByRole('radio', { name: 'Moto' })).toBeChecked();
    await expect(settings(page).getByRole('button', { name: 'Actif : Ma KTM' })).toBeVisible();
    await expect(settings(page).getByLabel("Pays d'origine")).toHaveValue('CH');
    await expect(settings(page).getByRole('button', { name: 'Partager Groad' })).toBeVisible();
    await expect(settings(page).getByText(/^Groad \d+\.\d+\.\d+ ·/)).toBeVisible();

    await page.reload();
    await expect(map(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { name: 'Qui prend la route ?' })).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('chaque profil a ses propres réglages', async ({ page }) => {
    await page.goto('/');
    await createProfileViaUi(page, 'Alice');
    await openSettings(page);
    await settings(page).getByRole('radio', { name: 'Clair' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await signOut(page);
    await createProfileViaUi(page, 'Bruno');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await signOut(page);

    await page.getByRole('button', { name: /^Alice/ }).click();
    await expect(map(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith(':settings')));
    expect(keys).toHaveLength(2);
  });

  test('un profil verrouillé demande son mot de passe', async ({ page }) => {
    await page.goto('/');
    await createProfileViaUi(page, 'Dora', { password: 'sentier-2025' });
    await signOut(page);

    await page.getByRole('button', { name: /^Dora/ }).click();
    await expect(page.getByText('Ce profil est verrouillé.')).toBeVisible();
    await page.getByLabel('Mot de passe', { exact: true }).fill('mauvais-mdp');
    await page.getByRole('button', { name: 'Ouvrir' }).click();
    await expect(page.getByRole('alert')).toHaveText('Mot de passe incorrect.');
    await expect(map(page)).toHaveCount(0);

    await page.getByLabel('Mot de passe', { exact: true }).fill('sentier-2025');
    await page.getByRole('button', { name: 'Ouvrir' }).click();
    await expect(map(page)).toBeVisible({ timeout: 20_000 });
    // Le mot de passe n'est jamais conservé en clair.
    const stored = await page.evaluate(() => localStorage.getItem('groad:accounts'));
    expect(stored).not.toContain('sentier-2025');
  });

  test('supprimer un profil efface ses données', async ({ page }) => {
    await page.goto('/');
    await createProfileViaUi(page, 'Eva');
    const ns = await page.evaluate(() => (JSON.parse(localStorage.getItem('groad:accounts')!) as { ns: string }[])[0].ns);
    await expect.poll(() => page.evaluate(() => indexedDB.databases().then((dbs) => dbs.map((d) => d.name)))).toContain(ns);

    await openSettings(page);
    await settings(page).getByRole('button', { name: /Supprimer ce profil/ }).click();
    await settings(page).getByRole('button', { name: 'Supprimer définitivement' }).click();
    await expect(page.getByRole('heading', { name: 'Bienvenue' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => indexedDB.databases().then((dbs) => dbs.map((d) => d.name)))).not.toContain(ns);
    const leftovers = await page.evaluate((prefix) => Object.keys(localStorage).filter((k) => k.startsWith(prefix)), `${ns}:`);
    expect(leftovers).toEqual([]);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('groad:accounts') ?? '[]'))).toEqual([]);
  });

  test('un profil peut être verrouillé puis déverrouillé depuis les réglages', async ({ page }) => {
    await page.goto('/');
    await createProfileViaUi(page, 'Félix');
    await openSettings(page);
    await settings(page).getByRole('button', { name: 'Verrouiller avec un mot de passe' }).click();
    await settings(page).getByLabel(/^Nouveau mot de passe/).fill('court');
    await settings(page).getByRole('button', { name: 'Enregistrer' }).click();
    await expect(settings(page).getByRole('alert')).toContainText('au moins 8 caractères');
    await settings(page).getByLabel(/^Nouveau mot de passe/).fill('un-bon-mot-de-passe');
    await settings(page).getByRole('button', { name: 'Enregistrer' }).click();
    await expect(settings(page).getByRole('button', { name: 'Changer le mot de passe' })).toBeVisible();

    await settings(page).getByRole('button', { name: 'Retirer le verrou' }).click();
    await settings(page).getByLabel('Mot de passe actuel').fill('faux-mot-de-passe');
    await settings(page).getByRole('button', { name: 'Retirer le verrou' }).last().click();
    await expect(settings(page).getByRole('alert')).toHaveText('Mot de passe actuel incorrect.');
    await settings(page).getByLabel('Mot de passe actuel').fill('un-bon-mot-de-passe');
    await settings(page).getByRole('button', { name: 'Retirer le verrou' }).last().click();
    await expect(settings(page).getByRole('button', { name: 'Verrouiller avec un mot de passe' })).toBeVisible();
  });
});

test.describe('données existantes (version « OffRoad Nav »)', () => {
  test('sont reprises par le premier profil, sans refaire la configuration', async ({ page }) => {
    await page.addInitScript(() => {
      if (!localStorage.getItem('groad:accounts')) localStorage.setItem('offroad:settings', JSON.stringify({ state: { theme: 'light', defaultActivity: 'vtt' }, version: 2 }));
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Créer mon profil' }).click();
    await page.getByLabel('Votre nom').fill('Gaëlle');
    await expect(page.getByRole('switch', { name: /Reprendre mes parcours existants/ })).toBeChecked();
    await expect(page.getByText('Étape 1 sur 1')).toBeVisible();
    await page.getByRole('button', { name: 'Terminer' }).click();
    await expect(map(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await openSettings(page);
    await expect(settings(page).getByRole('radio', { name: 'Vélo' })).toBeChecked();
  });
});

test.describe('accessibilité de la connexion', () => {
  async function violations(page: Page): Promise<string[]> {
    // Le logo se trace puis les écrans apparaissent en fondu : attendre la fin avant de mesurer les contrastes.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'));
    await page.waitForTimeout(150);
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    return result.violations.map((v) => `${v.id} (${v.impact}) : ${v.nodes.slice(0, 4).map((n) => n.target.join(' ')).join(' | ')}`);
  }

  test('accueil et assistant (5 étapes)', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Bienvenue' })).toBeVisible();
    expect(await violations(page)).toEqual([]);

    await page.getByRole('button', { name: 'Créer mon profil' }).click();
    await page.getByRole('switch', { name: /Verrouiller avec un mot de passe/ }).click();
    expect(await violations(page)).toEqual([]);
    await page.getByLabel('Votre nom').fill('Hugo');
    await page.getByLabel(/^Mot de passe/).fill('un-bon-mot-de-passe');
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByRole('heading', { name: "D'où venez-vous ?" })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByRole('heading', { name: 'Comment roulez-vous ?' })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByRole('heading', { name: 'En navigation' })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByRole('heading', { name: 'Vos données, vos choix' })).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });

  test('choix du profil et déverrouillage', async ({ page }) => {
    await page.goto('/');
    await createProfileViaUi(page, 'Hugo', { password: 'un-bon-mot-de-passe' });
    await signOut(page);
    expect(await violations(page)).toEqual([]);
    await page.getByRole('button', { name: /^Hugo/ }).click();
    await expect(page.getByText('Ce profil est verrouillé.')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
});
