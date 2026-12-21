import { expect, test } from '@playwright/test';
import { importSampleTrack, openRoutes } from './support';

const seedSettings = (state: object) => localStorage.setItem('offroad:settings', JSON.stringify({ state, version: 2 }));

const denyGps = () => {
  const failure = { code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
  navigator.geolocation.watchPosition = (_ok, error) => {
    setTimeout(() => error?.(failure as GeolocationPositionError), 50);
    return 1;
  };
  navigator.geolocation.getCurrentPosition = (_ok, error) => error?.(failure as GeolocationPositionError);
  navigator.geolocation.clearWatch = () => {};
};

test('la recherche de destination demande le nouvel accord et utilise le secours si Photon échoue', async ({ page }) => {
  await page.addInitScript(seedSettings, { geocodingConsent: true });
  await page.route('https://photon.komoot.io/**', (route) => route.abort());
  let fallbackRequests = 0;
  await page.route('https://geocoding-api.open-meteo.com/**', (route) => {
    fallbackRequests++;
    return route.fulfill({ json: { results: [{ id: 1, name: 'Chaudefontaine', latitude: 47.34, longitude: 6.16, admin2: 'Doubs', country: 'France' }] } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
  await page.getByRole('combobox', { name: 'Destination' }).fill('Chaudefontaine');
  await expect(page.getByText('geocoding-api.open-meteo.com')).toBeVisible();
  expect(fallbackRequests).toBe(0);
  await page.getByRole('button', { name: "Autoriser la recherche d'adresse" }).click();
  await expect(page.getByRole('option', { name: /Chaudefontaine.*Doubs/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open-Meteo' })).toBeVisible();
  await page.getByRole('option', { name: /Chaudefontaine.*Doubs/ }).click();
  await expect(page.getByRole('combobox', { name: 'Destination' })).toHaveValue(/Chaudefontaine/);
  expect(fallbackRequests).toBe(1);
});

test('un ancien assistant ne réautorise pas le nouveau service dans la création de parcours', async ({ page }) => {
  await page.addInitScript(() => {
    const profiles = JSON.parse(localStorage.getItem('groad:accounts') ?? '[]');
    profiles[0].setup = { activity: '4x4', routingConsent: true, geocodingConsent: true, osmConsent: false, weatherConsent: false };
    localStorage.setItem('groad:accounts', JSON.stringify(profiles));
  });
  await page.route('https://photon.komoot.io/**', (route) => route.abort());
  let fallbackRequests = 0;
  await page.route('https://geocoding-api.open-meteo.com/**', (route) => {
    fallbackRequests++;
    return route.fulfill({ json: { results: [{ id: 1, name: 'Chaudefontaine', latitude: 47.34, longitude: 6.16, admin2: 'Doubs', country: 'France' }] } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Créer un parcours' }).click();
  await page.getByRole('combobox', { name: 'Départ' }).fill('Chaudefontaine');
  await expect(page.getByText('geocoding-api.open-meteo.com')).toBeVisible();
  expect(fallbackRequests).toBe(0);
  await page.getByRole('button', { name: "Autoriser la recherche d'adresse" }).click();
  await expect(page.getByRole('option', { name: /Chaudefontaine.*Doubs/ })).toBeVisible();
  expect(fallbackRequests).toBe(1);
});

test.describe('bienvenue et listes vides', () => {
  test('propose de centrer la carte une seule fois', async ({ page }) => {
    await page.goto('/');
    const welcome = page.getByRole('region', { name: 'Bienvenue' });
    await expect(welcome).toBeVisible();
    await expect(welcome.getByRole('button', { name: 'Centrer sur ma position' })).toBeVisible();
    await welcome.getByRole('button', { name: 'Fermer la bienvenue' }).click();
    await expect(welcome).toBeHidden();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Mes parcours' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Bienvenue' })).toHaveCount(0);
  });

  test('Mes parcours vide propose de créer ou enregistrer', async ({ page }) => {
    await page.goto('/');
    await openRoutes(page);
    await expect(page.getByRole('button', { name: 'Créer un parcours' }).last()).toBeVisible();
    await page.getByRole('tab', { name: /Enregistrés/ }).click();
    await expect(page.getByRole('button', { name: 'Enregistrer un parcours' }).last()).toBeVisible();
  });

  test('les crédits de la carte sont repliés derrière l’icône « i »', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.maplibregl-ctrl-attrib-button')).toBeVisible();
    // Les crédits se remplissent quand les sources de la carte sont chargées.
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toContainText(/OpenStreetMap|OpenFreeMap/, { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(1000);
    await expect(page.locator('.maplibregl-ctrl-attrib')).not.toHaveClass(/maplibregl-compact-show/);
  });

  test('la boussole reste cachée tant que la carte est au nord', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Zoom avant' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Orienter la carte vers le nord' })).toHaveCount(0);
  });
});

test.describe('détail, suppression et état hors ligne', () => {
  test('le détail laisse voir la carte sur téléphone', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Feuille du bas : téléphone seulement.');
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    const sheet = page.getByRole('dialog', { name: 'Détails du parcours' });
    await expect(sheet).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const box = await sheet.boundingBox();
    const height = page.viewportSize()!.height;
    expect(box!.height).toBeLessThanOrEqual(height * 0.52);
  });

  test('la liste dit si la carte est téléchargée', async ({ page }) => {
    await page.goto('/');
    await importSampleTrack(page);
    await expect(page.getByText('Carte non téléchargée')).toBeVisible();
  });

  test('supprimer se fait sans confirmation et peut être annulé', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', (dialog) => {
      dialogs++;
      void dialog.dismiss();
    });
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
    await expect(page.getByText('« Sortie E2E » supprimé.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Supprimer', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Supprimer', exact: true })).toBeVisible();
    await expect(page.getByText('Sortie E2E').first()).toBeVisible();
    expect(dialogs).toBe(0);
  });
});

test.describe('localisation refusée', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(denyGps);
  });

  test("un seul message avec l'aide pour autoriser la position", async ({ page }) => {
    await page.goto('/');
    await page.getByRole('region', { name: 'Bienvenue' }).getByRole('button', { name: 'Fermer la bienvenue' }).click();
    await page.getByRole('button', { name: 'Ma position' }).click();
    await expect(page.getByText(/Accès à la position refusé/)).toBeVisible();
    await page.getByRole('button', { name: /Comment l.autoriser/ }).click();
    const help = page.getByRole('dialog', { name: 'Autoriser la localisation' });
    await expect(help).toBeVisible();
    await expect(help.getByRole('listitem').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(help).toBeHidden();
  });

  test('pendant la navigation, la bannière remplace la notification', async ({ page }) => {
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    await expect(page.getByText('Localisation indisponible : impossible de suivre le parcours.')).toBeVisible();
    await expect(page.getByText(/Accès à la position refusé/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Comment l.autoriser/ })).toHaveCount(1);
  });
});

test.describe('thème automatique', () => {
  test('passe en nuit après le coucher du soleil, pas en plein jour', async ({ browser }) => {
    for (const [time, expected] of [
      ['2025-06-21T22:30:00Z', 'night'],
      ['2025-06-21T10:00:00Z', 'light'],
    ] as const) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.addInitScript(seedSettings, { theme: 'light', themeAuto: true });
      await page.clock.install({ time: new Date(time) });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', expected);
      await context.close();
    }
  });

  test('sans le réglage, le thème choisi reste', async ({ page }) => {
    await page.addInitScript(seedSettings, { theme: 'light', themeAuto: false });
    await page.clock.install({ time: new Date('2025-06-21T22:30:00Z') });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});

test.describe('tableau de bord de navigation', () => {
  test('affiche vitesse, cap, altitude et arrivée en grand, avec des boutons de 56 px', async ({ page }) => {
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    await expect(page.getByRole('button', { name: 'Arrêter la navigation' })).toBeVisible();
    // Sur téléphone, le panneau démarre réduit pour laisser voir la carte.
    const expand = page.getByRole('button', { name: 'Agrandir le panneau de navigation' });
    if (await expand.isVisible()) await expand.click();
    await page.getByRole('button', { name: 'Tableau de bord' }).click();
    const board = page.getByRole('group', { name: 'Tableau de bord' });
    for (const label of ['Vitesse', 'Cap', 'Altitude', 'Restant', 'Arrivée ≈']) await expect(board.getByText(label, { exact: true })).toBeVisible();
    const stop = await page.getByRole('button', { name: 'Arrêter la navigation' }).boundingBox();
    expect(stop!.height).toBeGreaterThanOrEqual(55);
    const toggle = await page.getByRole('button', { name: 'Tableau de bord' }).boundingBox();
    expect(toggle!.width).toBeGreaterThanOrEqual(55);
  });
});
