import { expect, test, type Page } from '@playwright/test';
import { trackProblems } from './support';

async function openGarage(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Paramètres' }).click();
  await page.getByRole('button', { name: /Ajouter mon véhicule|Gérer mes véhicules|Actif :/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Mon garage' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('garage : catalogue, manuel, 3D et rappels', () => {
  test('les suggestions de marque et de modèle tolèrent les fautes de frappe', async ({ page }) => {
    const problems = trackProblems(page);
    const garage = await openGarage(page);
    await garage.getByRole('button', { name: 'Ajouter un véhicule' }).click();
    await garage.getByRole('radiogroup', { name: 'Type de véhicule' }).getByRole('radio', { name: 'Moto' }).click();

    await garage.getByRole('combobox', { name: 'Marque' }).fill('husqvarma');
    await garage.getByRole('option', { name: 'Husqvarna' }).click();
    await expect(garage.getByRole('combobox', { name: 'Marque' })).toHaveValue('Husqvarna');

    await garage.getByRole('combobox', { name: 'Modèle' }).fill('fe350');
    const option = garage.getByRole('option', { name: /^FE 350/ }).first();
    await expect(option).toContainText('Moto tout-terrain');
    await option.click();
    await expect(garage.getByRole('combobox', { name: 'Modèle' })).toHaveValue('FE 350');

    await garage.getByLabel('Année modèle').fill('2023');
    await garage.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(garage.getByText(/Moto · 2023/)).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('un modèle saisi sans marque propose la marque avec lui', async ({ page }) => {
    const garage = await openGarage(page);
    await garage.getByRole('button', { name: 'Ajouter un véhicule' }).click();
    await garage.getByRole('radiogroup', { name: 'Type de véhicule' }).getByRole('radio', { name: 'Moto' }).click();
    await garage.getByRole('combobox', { name: 'Modèle' }).fill('ténéré 700');
    await garage.getByRole('option', { name: /^Yamaha Ténéré 700/ }).first().click();
    await expect(garage.getByRole('combobox', { name: 'Marque' })).toHaveValue('Yamaha');
    await expect(garage.getByRole('combobox', { name: 'Modèle' })).toHaveValue('Ténéré 700');
  });

  test('l’exemple FE 350 : vue 3D, manuel, recherche et rappels en heures', async ({ page }) => {
    test.setTimeout(90_000);
    const problems = trackProblems(page);
    const garage = await openGarage(page);
    await garage.getByRole('button', { name: 'Exemple : Husqvarna FE 350 Enduro' }).click();
    await expect(page.getByText(/FE 350 ajoutée avec ses rappels/)).toBeVisible();

    const fiche = page.getByRole('dialog', { name: 'Husqvarna FE 350' });
    // Vue 3D : le modèle se charge à la demande et ses repères désignent les organes.
    const view = fiche.getByTestId('vehicle-3d');
    await expect(view).toBeVisible({ timeout: 30_000 });
    await expect(view.locator('canvas')).toBeVisible();
    // Les repères se chevauchent à l'écran : on active celui-ci directement plutôt que par un clic au pixel près.
    await view.getByRole('button', { name: /^Filtre à air/ }).dispatchEvent('click');
    await expect(fiche.getByRole('heading', { name: 'Filtre à air' })).toBeVisible();
    await expect(fiche.getByText('Filtre à air : nettoyage et huilage')).toBeVisible();
    await expect(fiche.getByText(/Nettoyer la mousse avec un nettoyant spécial/)).toBeVisible();
    await expect(fiche.getByText('Fréquence du constructeur')).toBeVisible();

    // Liste des organes : l'équivalent au clavier des repères.
    await fiche.getByRole('group', { name: 'Organes à entretenir' }).getByRole('button', { name: /^Chaîne/ }).click();
    await expect(fiche.getByText('Chaîne : contrôle de l’usure et de la tension')).toBeVisible();

    // Manuel : recherche tolérante et fiche technique.
    await fiche.getByRole('tab', { name: 'Manuel' }).click();
    await expect(fiche.getByText(/Année modèle non renseignée/)).toBeVisible();
    await expect(fiche.getByText('90/90-21')).toBeVisible();
    await fiche.getByRole('searchbox', { name: 'Rechercher dans le manuel' }).fill('vidnage');
    const result = fiche.getByRole('button', { name: /Vidange moteur, filtre à huile et crépines/ });
    await expect(result).toBeVisible();
    await result.click();
    await expect(fiche.getByText(/Faire chauffer le moteur quelques minutes/)).toBeVisible();
    await fiche.getByRole('searchbox', { name: 'Rechercher dans le manuel' }).fill('quand changer la chaine');
    await expect(fiche.getByRole('button', { name: /Chaîne : contrôle de l’usure/ })).toBeVisible();
    await fiche.getByRole('searchbox', { name: 'Rechercher dans le manuel' }).fill('zzzzqqq');
    await expect(fiche.getByText(/Aucune instruction ne correspond/)).toBeVisible();

    // Rappels : suivis en heures, retrouvés dans « Statistiques et entretien ».
    await fiche.getByRole('tab', { name: 'Rappels' }).click();
    await expect(fiche.getByRole('button', { name: 'Tous les entretiens sont suivis' })).toBeDisabled();
    await fiche.getByRole('button', { name: 'Statistiques et entretien' }).click();
    const stats = page.getByRole('dialog', { name: 'Statistiques et entretien' });
    await expect(stats.getByText('Vidange moteur, filtre à huile et crépines')).toBeVisible();
    await expect(stats.getByText(/0 \/ 15 h/).first()).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('un rappel du manuel se suit, se remet à zéro et se retire', async ({ page }) => {
    const garage = await openGarage(page);
    await garage.getByRole('button', { name: 'Ajouter un véhicule' }).click();
    await garage.getByRole('radiogroup', { name: 'Type de véhicule' }).getByRole('radio', { name: 'Voiture' }).click();
    await garage.getByRole('combobox', { name: 'Marque' }).fill('suzuki');
    await garage.getByRole('option', { name: 'Suzuki' }).click();
    await garage.getByRole('combobox', { name: 'Modèle' }).fill('jimny');
    await garage.getByRole('option', { name: /^Jimny / }).first().click();
    await garage.getByRole('button', { name: 'Enregistrer' }).click();

    await garage.getByRole('button', { name: /^Manuel et vue 3D/ }).click();
    const fiche = page.getByRole('dialog', { name: 'Suzuki Jimny' });
    await fiche.getByRole('tab', { name: 'Rappels' }).click();
    await expect(fiche.getByText(/4x4 \/ SUV/).first()).toBeVisible();
    await fiche.getByRole('button', { name: /^Vidange moteur et filtre à huile/ }).click();
    await fiche.getByRole('button', { name: 'Me le rappeler' }).click();
    await expect(fiche.getByRole('progressbar', { name: /^Usure : Vidange/ })).toBeVisible();
    await fiche.getByRole('button', { name: 'Fait aujourd’hui' }).click();
    await fiche.getByRole('button', { name: 'Ne plus suivre' }).click();
    await expect(fiche.getByRole('button', { name: 'Me le rappeler' })).toBeVisible();
  });

  test('le garage s’ouvre depuis Outils ; la fiche propose le manuel officiel et des commandes 3D', async ({ page }) => {
    test.setTimeout(90_000);
    const problems = trackProblems(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Outils', exact: true }).click();
    await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Garage/ }).click();
    const garage = page.getByRole('dialog', { name: 'Mon garage' });
    await expect(garage).toBeVisible();
    await garage.getByRole('button', { name: 'Exemple : Husqvarna FE 350 Enduro' }).click();

    const fiche = page.getByRole('dialog', { name: 'Husqvarna FE 350' });
    // Manuel officiel : page des manuels du constructeur, dans un nouvel onglet.
    const manual = fiche.getByRole('link', { name: /Ouvrir le manuel officiel Husqvarna/ });
    await expect(manual).toHaveAttribute('href', /^https:\/\/www\.husqvarna-motorcycles\.com\//);
    await expect(manual).toHaveAttribute('target', '_blank');
    await expect(manual).toHaveAttribute('rel', /noopener/);

    // Commandes de la vue 3D
    const view = fiche.getByTestId('vehicle-3d');
    await expect(view.locator('canvas')).toBeVisible({ timeout: 30_000 });
    const tools = view.getByRole('toolbar', { name: 'Commandes de la vue 3D' });
    const xray = tools.getByRole('button', { name: 'Vue technique (transparence)' });
    await expect(xray).toHaveAttribute('aria-pressed', 'false');
    await xray.click();
    await expect(xray).toHaveAttribute('aria-pressed', 'true');
    const spin = tools.getByRole('button', { name: 'Rotation automatique' });
    const before = await spin.getAttribute('aria-pressed');
    await spin.click();
    await expect(spin).not.toHaveAttribute('aria-pressed', before ?? '');

    // Choisir un organe amène la caméra dessus ; « Vue d’ensemble » revient en arrière et désélectionne.
    await view.getByRole('button', { name: /^Filtre à air/ }).dispatchEvent('click');
    await expect(fiche.getByRole('heading', { name: 'Filtre à air' })).toBeVisible();
    await tools.getByRole('button', { name: 'Vue d’ensemble' }).click();
    await expect(fiche.getByRole('heading', { name: 'Filtre à air' })).toBeHidden();
    expect(problems).toEqual([]);
  });

  test('un quad : catalogue, manuel, vue 3D et manuel officiel du constructeur', async ({ page }) => {
    test.setTimeout(90_000);
    const garage = await openGarage(page);
    await garage.getByRole('button', { name: 'Ajouter un véhicule' }).click();
    await garage.getByRole('radiogroup', { name: 'Type de véhicule' }).getByRole('radio', { name: 'Quad' }).click();
    await garage.getByRole('combobox', { name: 'Marque' }).fill('can am');
    await garage.getByRole('option', { name: 'Can-Am' }).click();
    await garage.getByRole('combobox', { name: 'Modèle' }).fill('outlander 850');
    await garage.getByRole('option', { name: /^Outlander 850/ }).first().click();
    await garage.getByRole('button', { name: 'Enregistrer' }).click();

    await garage.getByRole('button', { name: /^Manuel et vue 3D/ }).click();
    const fiche = page.getByRole('dialog', { name: 'Can-Am Outlander 850' });
    await expect(fiche.getByTestId('vehicle-3d').locator('canvas')).toBeVisible({ timeout: 30_000 });
    await expect(fiche.getByRole('link', { name: /Ouvrir le manuel officiel Can-Am/ })).toHaveAttribute('href', 'https://www.operatorsguides.brp.com/');
    await fiche.getByRole('tab', { name: 'Manuel' }).click();
    await expect(fiche.getByText(/Quad de loisir ou utilitaire/).first()).toBeVisible();
    await fiche.getByRole('searchbox', { name: 'Rechercher dans le manuel' }).fill('courroie variateur');
    await expect(fiche.getByRole('button', { name: /variateur/i }).first()).toBeVisible();
  });

  test('une marque sans page de manuels connue renvoie vers une recherche limitée à son site officiel', async ({ page }) => {
    const garage = await openGarage(page);
    await garage.getByRole('button', { name: 'Ajouter un véhicule' }).click();
    await garage.getByRole('radiogroup', { name: 'Type de véhicule' }).getByRole('radio', { name: 'Voiture' }).click();
    await garage.getByRole('combobox', { name: 'Marque' }).fill('suzuki');
    await garage.getByRole('option', { name: 'Suzuki' }).click();
    await garage.getByRole('combobox', { name: 'Modèle' }).fill('jimny');
    await garage.getByRole('option', { name: /^Jimny / }).first().click();
    await garage.getByRole('button', { name: 'Enregistrer' }).click();
    await garage.getByRole('button', { name: /^Manuel et vue 3D/ }).click();
    const fiche = page.getByRole('dialog', { name: 'Suzuki Jimny' });
    const link = fiche.getByRole('link', { name: /Chercher le manuel officiel Suzuki Jimny/ });
    await expect(link).toHaveAttribute('href', /^https:\/\/duckduckgo\.com\/\?q=site%3Asuzuki\.fr%20Jimny/);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(fiche.getByText(/Recherche limitée au site officiel du constructeur \(suzuki\.fr\)/)).toBeVisible();
  });
});
