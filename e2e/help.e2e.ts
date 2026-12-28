import { expect, test, type Page } from '@playwright/test';
import { spyClipboard, copied, trackProblems } from './support';

async function openTool(page: Page, tile: RegExp, panel: string): Promise<void> {
  await page.getByRole('button', { name: 'Outils', exact: true }).click();
  await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: tile }).click();
  await expect(page.getByRole('dialog', { name: panel })).toBeVisible();
}

test.describe('aide', () => {
  test('le guide se parcourt et se filtre, accents et ordre des mots compris', async ({ page }) => {
    const problems = trackProblems(page);
    await page.goto('/');
    await openTool(page, /^Aide/, 'Aide');
    const help = page.getByRole('dialog', { name: 'Aide' });
    const topics = help.getByRole('list', { name: "Sujets d'aide" }).locator(':scope > li');
    expect(await topics.count()).toBeGreaterThan(8);

    const first = topics.first().getByRole('button').first();
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await first.click();
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    await expect(topics.first().getByRole('list').first()).toBeVisible();

    await help.getByRole('searchbox', { name: "Rechercher dans l'aide" }).fill('TUILES');
    await expect(topics).toHaveCount(1);
    await expect(topics.first()).toContainText('Utiliser sans Internet');
    // Un résultat unique est déplié d'office.
    await expect(topics.first().getByRole('button').first()).toHaveAttribute('aria-expanded', 'true');

    await help.getByRole('searchbox').fill('zzzinconnuzzz');
    await expect(help.getByRole('status')).toContainText('Aucun sujet ne correspond');
    expect(problems).toEqual([]);
  });

  test('un sujet ouvre l’écran qu’il décrit', async ({ page }) => {
    await page.goto('/');
    await openTool(page, /^Aide/, 'Aide');
    const help = page.getByRole('dialog', { name: 'Aide' });
    await help.getByRole('searchbox').fill('coordonnees');
    await help.getByRole('list', { name: "Sujets d'aide" }).getByRole('button', { name: 'Ouvrir les outils' }).click();
    await expect(page.getByRole('dialog', { name: 'Outils' })).toBeVisible();
    await expect(help).toBeHidden();
  });

  test('le guide s’ouvre aussi depuis les réglages', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Paramètres' }).click();
    await page.getByRole('dialog', { name: 'Paramètres' }).getByRole('button', { name: "Guide d'utilisation" }).click();
    await expect(page.getByRole('dialog', { name: 'Aide' })).toBeVisible();
  });

  test('la carte de bienvenue y mène, et ne s’affiche plus ensuite', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('region', { name: 'Bienvenue' }).getByRole('button', { name: "Guide d'utilisation" }).click();
    await expect(page.getByRole('dialog', { name: 'Aide' })).toBeVisible();
    await page.getByRole('dialog', { name: 'Aide' }).getByRole('button', { name: 'Fermer' }).click();
    await expect(page.getByRole('region', { name: 'Bienvenue' })).toHaveCount(0);
  });
});

test.describe('suggestions', () => {
  test('une suggestion trop courte est refusée, une vraie est gardée sur l’appareil, copiable et supprimable', async ({ page }) => {
    const problems = trackProblems(page);
    await spyClipboard(page);
    await page.goto('/');
    await openTool(page, /^Suggestions/, 'Proposer une amélioration');
    const panel = page.getByRole('dialog', { name: 'Proposer une amélioration' });

    await panel.getByRole('textbox', { name: /Votre message/ }).fill('court');
    await panel.getByRole('button', { name: 'Enregistrer sur cet appareil' }).click();
    await expect(panel.getByRole('alert')).toContainText('au moins 10 caractères');

    await panel.getByRole('radio', { name: 'Problème' }).click();
    await panel.getByRole('textbox', { name: /Votre message/ }).fill('Le profil ne s’affiche pas quand je roule hors ligne.');
    await panel.getByRole('textbox', { name: /E-mail ou téléphone/ }).fill('moi@example.ch');
    await panel.getByRole('button', { name: 'Enregistrer sur cet appareil' }).click();

    const mine = panel.getByRole('list', { name: 'Mes suggestions' }).locator(':scope > li');
    await expect(mine).toHaveCount(1);
    await expect(mine.first()).toContainText('Problème');
    await expect(mine.first()).toContainText('Gardée sur cet appareil');
    await expect(panel.getByRole('textbox', { name: /Votre message/ })).toHaveValue('');

    await mine.first().getByRole('button', { name: 'Copier' }).click();
    await expect.poll(() => copied(page)).toContain('Le profil ne s’affiche pas');
    expect(await copied(page)).toContain('Contact : moi@example.ch');
    expect(await copied(page)).toContain('Version :');

    // Elle survit à la fermeture du panneau.
    await panel.getByRole('button', { name: 'Fermer' }).click();
    await openTool(page, /^Suggestions/, 'Proposer une amélioration');
    await expect(page.getByRole('list', { name: 'Mes suggestions' }).locator(':scope > li')).toHaveCount(1);

    await page.getByRole('button', { name: 'Supprimer cette suggestion' }).click();
    await expect(page.getByRole('list', { name: 'Mes suggestions' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Annuler' }).click();
    await expect(page.getByRole('list', { name: 'Mes suggestions' }).locator(':scope > li')).toHaveCount(1);
    expect(problems).toEqual([]);
  });

  test('le brouillon est gardé quand on ferme le panneau', async ({ page }) => {
    await page.goto('/');
    await openTool(page, /^Suggestions/, 'Proposer une amélioration');
    await page.getByRole('textbox', { name: /Votre message/ }).fill('Un brouillon à reprendre plus tard.');
    await page.getByRole('dialog', { name: 'Proposer une amélioration' }).getByRole('button', { name: 'Fermer' }).click();
    await openTool(page, /^Suggestions/, 'Proposer une amélioration');
    await expect(page.getByRole('textbox', { name: /Votre message/ })).toHaveValue('Un brouillon à reprendre plus tard.');
  });
});
