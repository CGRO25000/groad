import { expect, test, type Page } from '@playwright/test';
import { importRoutes, importSampleTrack, openRoutes, TRIP_STAGES } from './support';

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
  await page.route('https://nominatim.openstreetmap.org/**', (route) => route.abort());
  let fallbackRequests = 0;
  await page.route('https://geocoding-api.open-meteo.com/**', (route) => {
    if (new URL(route.request().url()).searchParams.get('name') === 'Chaudefontaine') fallbackRequests++;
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
  await page.route('https://nominatim.openstreetmap.org/**', (route) => route.abort());
  let fallbackRequests = 0;
  await page.route('https://geocoding-api.open-meteo.com/**', (route) => {
    if (new URL(route.request().url()).searchParams.get('name') === 'Chaudefontaine') fallbackRequests++;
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

test("une adresse exacte se demande d'un geste et passe par le service d'adresses exactes", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('offroad:settings', JSON.stringify({ state: { geocodingConsent: true }, version: 4 })));
  await page.route('https://photon.komoot.io/**', (route) =>
    route.fulfill({ json: { features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [7.2476, 47.1368] }, properties: { street: 'Rue du Midi', city: 'Bienne', country: 'Suisse' } }] } }),
  );
  let exactQuery = '';
  await page.route('https://nominatim.openstreetmap.org/**', (route) => {
    exactQuery = new URL(route.request().url()).searchParams.get('q') ?? '';
    return route.fulfill({ json: [{ place_id: 1, lat: '47.1401', lon: '7.2478', address: { house_number: '12', road: 'Rue du Midi', postcode: '2502', city: 'Bienne', country: 'Suisse' } }] });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
  await page.getByRole('combobox', { name: 'Destination' }).fill('12 rue du Midi Bienne');
  await expect(page.getByRole('option', { name: /Rue du Midi/ })).toBeVisible();
  expect(exactQuery).toBe('');
  await page.getByRole('button', { name: /Chercher l'adresse exacte/ }).click();
  await expect(page.getByRole('option', { name: /12 Rue du Midi/ })).toBeVisible();
  expect(exactQuery).toBe('12 rue du Midi Bienne');
});

test('une faute de frappe propose les noms proches avec une remarque', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('offroad:settings', JSON.stringify({ state: { geocodingConsent: true }, version: 4 })));
  const asked: string[] = [];
  await page.route('https://photon.komoot.io/**', (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') ?? '';
    asked.push(q);
    const bienne = { type: 'Feature', geometry: { type: 'Point', coordinates: [7.2476, 47.1368] }, properties: { name: 'Bienne', type: 'city', country: 'Suisse' } };
    return route.fulfill({ json: { features: q === 'Bien' ? [bienne] : [] } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
  const input = page.getByRole('combobox', { name: 'Destination' });
  await input.fill('Biene');
  await expect(page.getByRole('option', { name: /Bienne/ })).toBeVisible();
  await expect(page.getByText('Pas de nom identique à « Biene » : noms proches.')).toBeVisible();
  expect(asked).toEqual(expect.arrayContaining(['Biene', 'Bien']));
  await page.getByRole('option', { name: /Bienne/ }).click();
  await expect(input).toHaveValue(/Bienne/);
});

test('sans aucun nom approchant, la recherche invite à vérifier l’orthographe', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('offroad:settings', JSON.stringify({ state: { geocodingConsent: true }, version: 4 })));
  await page.route('https://photon.komoot.io/**', (route) => route.fulfill({ json: { features: [] } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
  await page.getByRole('combobox', { name: 'Destination' }).fill('Zzqxwv');
  await expect(page.getByText(/Aucun résultat, même approchant/)).toBeVisible();
});

test.describe('point choisi sur la carte', () => {
  test.use({ permissions: ['geolocation'], geolocation: { latitude: 47.23, longitude: 6.02 } });

  // Les touchers donnés avant la fin du chargement de la carte sont perdus : on retouche jusqu'à ce que le point apparaisse.
  const pickPoint = async (page: Page, x: number, y: number) => {
    const card = page.getByRole('region', { name: 'Point choisi' });
    await expect(async () => {
      await page.locator('canvas.maplibregl-canvas').click({ position: { x, y } });
      await expect(card).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    return card;
  };

  test('un toucher sur la carte propose « Y aller » avant d’ouvrir Naviguer', async ({ page }) => {
    await page.goto('/');
    const card = await pickPoint(page, 200, 300);
    await expect(page.getByRole('region', { name: 'Naviguer' })).toHaveCount(0);
    await card.getByRole('button', { name: 'Y aller' }).click();
    await expect(page.getByRole('region', { name: 'Naviguer' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Destination' })).toHaveValue('Point sur la carte');
    await expect(card).toHaveCount(0);
  });

  test('un autre toucher déplace le point, la croix le retire', async ({ page }) => {
    await page.goto('/');
    const card = await pickPoint(page, 200, 300);
    const coordinates = card.locator('p');
    const first = await coordinates.textContent();
    await page.locator('canvas.maplibregl-canvas').click({ position: { x: 260, y: 380 } });
    await expect(coordinates).not.toHaveText(first!);
    await card.getByRole('button', { name: 'Fermer le point choisi' }).click();
    await expect(card).toHaveCount(0);
  });

  test('un toucher n’en choisit pas pendant la recherche d’itinéraire', async ({ page }) => {
    await page.goto('/');
    const card = await pickPoint(page, 200, 300);
    await card.getByRole('button', { name: 'Fermer le point choisi' }).click();
    await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
    await page.locator('canvas.maplibregl-canvas').click({ position: { x: 200, y: 200 } });
    await page.waitForTimeout(600);
    await expect(card).toHaveCount(0);
  });
});

test.describe('clavier à l’écran sur téléphone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Interface mobile seulement.');
  test.use({ permissions: ['geolocation'], geolocation: { latitude: 47.23, longitude: 6.02 } });

  // Le clavier recouvre le bas de la page sans la redimensionner (comme sur iPhone) : seule la zone visible rapetisse.
  const coverBottom = (page: Page, visibleHeight: number) =>
    page.evaluate((height) => {
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, value: height });
      Object.defineProperty(window.visualViewport!, 'offsetTop', { configurable: true, value: 0 });
    }, visibleHeight);

  test('la feuille reste au-dessus du clavier et les commandes de la carte s’effacent', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Outils', exact: true }).click();
    await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Coordonnées/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Coordonnées' });
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('button', { name: 'Paramètres', exact: true })).toBeVisible();

    await coverBottom(page, 380);
    await dialog.getByLabel('Coordonnées à chercher').focus();
    await expect(page.locator('html')).toHaveAttribute('data-keyboard', '');
    await expect(page.getByRole('button', { name: 'Paramètres', exact: true })).toBeHidden();
    await expect.poll(async () => { const box = (await dialog.boundingBox())!; return Math.round(box.y + box.height); }).toBeLessThanOrEqual(381);
    expect((await dialog.boundingBox())!.height).toBeLessThanOrEqual(380);

    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await coverBottom(page, 839);
    await expect(page.locator('html')).not.toHaveAttribute('data-keyboard', '');
    await expect(page.getByRole('button', { name: 'Paramètres', exact: true })).toBeVisible();
  });

  test('un toucher sur la carte referme le clavier', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
    await coverBottom(page, 380);
    const input = page.getByRole('combobox', { name: 'Destination' });
    await input.focus();
    await expect(page.locator('html')).toHaveAttribute('data-keyboard', '');
    await page.mouse.click(30, 70);
    await expect(input).not.toBeFocused();
    await coverBottom(page, 839);
    await expect(page.locator('html')).not.toHaveAttribute('data-keyboard', '');
  });
});

test.describe('recherche et carte sur téléphone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Feuille mobile seulement.');
  test.use({ permissions: ['geolocation'], geolocation: { latitude: 47.23, longitude: 6.02 } });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
  });

  test('garde la carte et les résultats visibles au-dessus du clavier', async ({ page }) => {
    const height = 380;
    await page.evaluate((visibleHeight) => {
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, value: visibleHeight });
      Object.defineProperty(window.visualViewport!, 'offsetTop', { configurable: true, value: 0 });
    }, height);
    const input = page.getByRole('combobox', { name: 'Destination' });
    await input.fill('47.1368, 7.2476');
    await expect(page.getByRole('option').first()).toBeVisible();
    const sheet = page.getByRole('region', { name: 'Naviguer' });
    await expect.poll(async () => (await sheet.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(100);
    await expect.poll(async () => { const box = (await sheet.boundingBox())!; return box.y + box.height; }).toBeLessThanOrEqual(height + 1);
    await expect(page.getByRole('radiogroup', { name: 'Véhicule' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Démarrer la navigation' })).toBeHidden();
    await page.getByRole('button', { name: 'Masquer le clavier' }).click();
    await expect(input).toHaveValue('47.1368, 7.2476');
    await expect(page.getByRole('option').first()).toBeVisible();
    await page.getByRole('option').first().click();
    await expect(input).not.toBeFocused();
    await expect(page.getByRole('radiogroup', { name: 'Véhicule' })).toBeVisible();
  });

  test('reste utilisable lorsque le clavier réduit la fenêtre', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 480 });
    const input = page.getByRole('combobox', { name: 'Destination' });
    await input.fill('47.1368, 7.2476');
    const option = page.getByRole('option').first();
    await expect(option).toBeVisible();
    const sheet = page.getByRole('region', { name: 'Naviguer' });
    const box = (await sheet.boundingBox())!;
    const optionBox = (await option.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(100);
    expect(optionBox.y + optionBox.height).toBeLessThanOrEqual(480);
    await option.click();
    await expect(input).not.toBeFocused();
    await expect(page.getByRole('button', { name: 'Démarrer la navigation' })).toBeVisible();
  });

  test('adapte la recherche à un téléphone en paysage', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    const sheet = page.getByRole('region', { name: 'Naviguer' });
    await expect(page.getByRole('button', { name: 'Réduire la recherche pour voir la carte' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Afficher les données GPS' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sheet-h')))).toBeGreaterThan(0);
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, value: 200 });
      Object.defineProperty(window.visualViewport!, 'offsetTop', { configurable: true, value: 0 });
    });
    const input = page.getByRole('combobox', { name: 'Destination' });
    await input.fill('47.1368, 7.2476');
    await expect(page.getByRole('option').first()).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(50);
    expect(box.y + box.height).toBeLessThanOrEqual(201);
    await page.getByRole('option').first().click();
    await expect(input).not.toBeFocused();
    await expect(page.getByRole('radiogroup', { name: 'Véhicule' })).toBeVisible();
  });

  test('le panneau se réduit et la sélection sur la carte le rouvre', async ({ page }) => {
    const sheet = page.getByRole('region', { name: 'Naviguer' });
    await page.getByRole('button', { name: 'Réduire la recherche pour voir la carte' }).click();
    await expect(page.getByRole('combobox', { name: 'Destination' })).toBeHidden();
    expect((await sheet.boundingBox())!.height).toBeLessThan(140);
    await page.getByRole('button', { name: 'Agrandir la recherche' }).click();
    await page.getByRole('button', { name: 'Choisir sur la carte' }).click();
    await expect(sheet.getByText('Touchez la carte', { exact: true })).toBeVisible();
    expect((await sheet.boundingBox())!.height).toBeLessThan(140);
    const canvas = page.locator('canvas.maplibregl-canvas');
    await expect.poll(() => canvas.evaluate((element) => element.style.cursor)).toBe('crosshair');
    await canvas.click({ position: { x: 100, y: 200 } });
    await expect(page.getByRole('combobox', { name: 'Destination' })).toHaveValue('Point sur la carte');
    await expect(page.getByRole('radiogroup', { name: 'Véhicule' })).toBeVisible();
  });

  test('la poignée répond aux touchers et aux glissements tactiles', async ({ page }) => {
    const reduce = page.getByRole('button', { name: 'Réduire la recherche pour voir la carte' });
    await reduce.tap();
    const expand = page.getByRole('button', { name: 'Agrandir la recherche' });
    await expect(expand).toBeVisible();
    await expand.tap();
    await expect(reduce).toBeVisible();

    const bounds = (await reduce.boundingBox())!;
    const session = await page.context().newCDPSession(page);
    const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x, y: point.y + 60 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(expand).toBeVisible();
    await expand.tap();
    await expect(reduce).toBeVisible();
    await reduce.focus();
    await page.keyboard.press('Enter');
    await expect(expand).toBeVisible();
    await session.detach();
  });

  test('la feuille se glisse tout en haut de la page ou tout en bas', async ({ page }) => {
    const sheet = page.getByRole('region', { name: 'Naviguer' });
    const reduce = page.getByRole('button', { name: 'Réduire la recherche pour voir la carte' });
    const expand = page.getByRole('button', { name: 'Agrandir la recherche' });
    const viewport = page.viewportSize()!;
    const session = await page.context().newCDPSession(page);
    const drag = async (handle: typeof reduce, dy: number) => {
      const b = (await handle.boundingBox())!;
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 8; i++) {
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * i) / 8 }] });
        await page.waitForTimeout(20);
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const normalHeight = (await sheet.boundingBox())!.height;

    await drag(reduce, -viewport.height * 0.6);
    await expect.poll(async () => (await sheet.boundingBox())!.y).toBeLessThan(40);
    expect((await sheet.boundingBox())!.height).toBeGreaterThan(viewport.height - 60);
    await expect(page.getByRole('combobox', { name: 'Destination' })).toBeVisible();

    await drag(reduce, viewport.height * 0.7);
    await expect.poll(async () => (await sheet.boundingBox())!.height).toBeLessThan(70);
    await expect(expand).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Destination' })).toBeHidden();
    await expect.poll(async () => { const b = (await sheet.boundingBox())!; return Math.round(b.y + b.height); }).toBe(viewport.height);

    await expand.tap();
    await expect.poll(async () => Math.round((await sheet.boundingBox())!.height)).toBe(Math.round(normalHeight));
    await expect(page.getByRole('combobox', { name: 'Destination' })).toBeVisible();

    await reduce.focus();
    await page.keyboard.press('Home');
    await expect.poll(async () => (await sheet.boundingBox())!.y).toBeLessThan(40);
    await page.keyboard.press('End');
    await expect.poll(async () => (await sheet.boundingBox())!.height).toBeLessThan(70);
    await session.detach();
  });

  test('les données GPS restent accessibles sans masquer la carte', async ({ page }) => {
    const gps = page.getByRole('region', { name: 'Données GPS' });
    const expand = gps.getByRole('button', { name: 'Afficher les données GPS' });
    await expect(expand).toBeVisible();
    await expect(gps.getByText('Précision', { exact: true })).toBeHidden();
    expect((await gps.boundingBox())!.height).toBeLessThan(56);
    await expand.click();
    await expect(gps.getByText('Précision', { exact: true })).toBeVisible();
    await gps.getByRole('button', { name: 'Réduire les données GPS' }).click();
    await expect(gps.getByText('Précision', { exact: true })).toBeHidden();
  });
});

test('la recherche conserve les commandes sur grand écran', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Panneau latéral seulement.');
  await page.goto('/');
  await page.getByRole('button', { name: 'Naviguer vers une destination' }).click();
  await page.getByRole('combobox', { name: 'Destination' }).focus();
  await expect(page.getByRole('heading', { name: 'Naviguer' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Véhicule' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Démarrer la navigation' })).toBeVisible();
});

test.describe('carte épurée sur téléphone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Interface mobile seulement.');
  test.describe.configure({ timeout: 120_000 });
  test.use({ permissions: ['geolocation'], geolocation: { latitude: 47.23, longitude: 6.02 } });

  test('masque le tableau GPS pendant la visualisation sans arrêter la position', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Ma position', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Données GPS' })).toBeVisible();
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await expect(page.getByRole('region', { name: 'Données GPS' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Retour à la liste' }).click();
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    const tools = page.getByRole('button', { name: 'Outils de la carte' });
    await expect(tools).toBeVisible();
    await expect(page.getByRole('button', { name: 'Couches cartographiques' })).toHaveCount(0);
    await tools.click();
    const menu = page.getByRole('group', { name: 'Outils de la carte' });
    await expect(menu.getByRole('button', { name: 'Couches cartographiques' })).toBeVisible();
    await expect(menu.getByRole('button', { name: /position|sens du déplacement|nord/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await openRoutes(page);
    await page.getByRole('button', { name: 'Masquer de la carte' }).click();
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Données GPS' })).toBeVisible();
  });

  test('regroupe les actions de navigation et conserve le tableau de bord', async ({ page }) => {
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    await page.getByRole('button', { name: 'Agrandir le panneau de navigation' }).click();
    const actions = page.getByRole('button', { name: 'Options de navigation' });
    await expect(actions).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tableau de bord' })).toHaveCount(0);
    await actions.click();
    const menu = page.getByRole('group', { name: 'Options de navigation' });
    await expect(menu.getByRole('button', { name: 'Rechercher un lieu' })).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Prendre une photo' })).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Partager mon trajet' })).toBeVisible();
    for (const button of await menu.getByRole('button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await menu.getByRole('button', { name: 'Rechercher un lieu' }).click();
    await expect(page.getByRole('radiogroup', { name: 'Catégorie' })).toBeVisible();
    await actions.click();
    await menu.getByRole('button', { name: 'Rechercher un lieu' }).click();
    await actions.click();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(actions).toBeFocused();
    await actions.click();
    await menu.getByRole('button', { name: 'Tableau de bord' }).click();
    await expect(page.getByRole('group', { name: 'Tableau de bord' })).toBeVisible();
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Arrêter la navigation' })).toBeVisible();
    await page.getByRole('button', { name: 'Outils de la carte' }).click();
    const mapMenu = page.getByRole('group', { name: 'Outils de la carte' });
    await mapMenu.getByRole('button', { name: 'Couches cartographiques' }).click();
    await expect(page.getByRole('dialog', { name: 'Couches cartographiques' })).toBeVisible();
  });

  test('les options sont visibles dès l’arrivée, panneau réduit, et l’arrêt est une petite bulle', async ({ page }) => {
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    await expect(page.getByRole('button', { name: 'Agrandir le panneau de navigation' })).toBeVisible();
    const options = page.getByRole('button', { name: 'Options de navigation' });
    await expect(options).toBeVisible();
    const stop = (await page.getByRole('button', { name: 'Arrêter la navigation' }).boundingBox())!;
    expect(stop.width).toBeLessThan(60);
    expect(stop.height).toBeGreaterThanOrEqual(44);
    await options.click();
    await expect(page.getByRole('group', { name: 'Options de navigation' }).getByRole('button', { name: 'Partager mon trajet' })).toBeVisible();
    const menu = (await page.getByRole('group', { name: 'Options de navigation' }).boundingBox())!;
    expect(menu.x).toBeGreaterThanOrEqual(0);
    expect(menu.x + menu.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  });

  test('la poignée de navigation reste utilisable en paysage', async ({ page }) => {
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    await page.setViewportSize({ width: 844, height: 390 });
    const expand = page.getByRole('button', { name: 'Agrandir le panneau de navigation' });
    await expect(expand).toBeVisible();
    await expand.tap();
    await expect(page.getByRole('button', { name: 'Options de navigation' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sheet-h')))).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Réduire le panneau de navigation pour voir la carte' }).tap();
    await expect(expand).toBeVisible();
  });

  test('le road book reste accessible dans les actions de navigation', async ({ page }) => {
    await page.goto('/');
    await importRoutes(page, [TRIP_STAGES[0]]);
    await openRoutes(page);
    await page.getByText('Jura nord').first().click();
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    await page.getByRole('button', { name: 'Agrandir le panneau de navigation' }).click();
    const actions = page.getByRole('button', { name: 'Options de navigation' });
    await actions.click();
    await page.getByRole('button', { name: 'Afficher le road book' }).click();
    await expect(page.getByTitle('Road book — Jura nord')).toBeVisible();
    await actions.click();
    await page.getByRole('button', { name: 'Masquer le road book' }).click();
    await expect(page.getByTitle('Road book — Jura nord')).toHaveCount(0);
  });
});

test('la poignée des réglages fonctionne au toucher', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Feuille mobile seulement.');
  await page.goto('/');
  await page.getByRole('button', { name: 'Paramètres' }).tap();
  const panel = page.getByRole('dialog', { name: 'Paramètres' });
  const content = panel.getByRole('heading', { name: 'Hors ligne', exact: true });
  await expect(content).toBeVisible();
  await panel.getByRole('button', { name: 'Réduire le panneau pour voir la carte' }).tap();
  await expect(content).toBeHidden();
  await panel.getByRole('button', { name: 'Agrandir le panneau' }).tap();
  await expect(content).toBeVisible();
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
    await expect(page.getByRole('button', { name: 'Couches cartographiques' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zoom avant' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Zoom arrière' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Orienter la carte vers le nord' })).toHaveCount(0);
  });

  test('la carte reste zoomable au pincement', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Geste tactile seulement.');
    await page.goto('/');
    await page.getByRole('region', { name: 'Bienvenue' }).getByRole('button', { name: 'Fermer la bienvenue' }).click();
    await expect(page.getByRole('button', { name: 'Couches cartographiques' })).toBeEnabled();
    const zoomBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('offroad:view') ?? '{"state":{"zoom":7}}').state.zoom as number);
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 120, y: 350, id: 1 }, { x: 220, y: 350, id: 2 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 70, y: 350, id: 1 }, { x: 270, y: 350, id: 2 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('offroad:view') ?? '{"state":{"zoom":7}}').state.zoom as number)).toBeGreaterThan(zoomBefore);
    await session.detach();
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
  test('affiche vitesse, cap, altitude et arrivée en grand, avec des boutons de 56 px', async ({ page, isMobile }) => {
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    await expect(page.getByRole('button', { name: 'Arrêter la navigation' })).toBeVisible();
    // Sur téléphone, le panneau démarre réduit pour laisser voir la carte.
    const expand = page.getByRole('button', { name: 'Agrandir le panneau de navigation' });
    if (await expand.isVisible()) await expand.click();
    if (isMobile) await page.getByRole('button', { name: 'Options de navigation' }).click();
    await page.getByRole('button', { name: 'Tableau de bord' }).click();
    const board = page.getByRole('group', { name: 'Tableau de bord' });
    for (const label of ['Vitesse', 'Cap', 'Altitude', 'Restant', 'Arrivée ≈']) await expect(board.getByText(label, { exact: true })).toBeVisible();
    // Deux rangées seulement : le tableau de bord laisse de la place à la carte.
    expect((await board.boundingBox())!.height).toBeLessThan(170);
    const stop = await page.getByRole('button', { name: 'Arrêter la navigation' }).boundingBox();
    expect(stop!.height).toBeGreaterThanOrEqual(55);
    if (isMobile) await page.getByRole('button', { name: 'Options de navigation' }).click();
    const toggle = await page.getByRole('button', { name: 'Tableau de bord' }).boundingBox();
    expect(toggle!.width).toBeGreaterThanOrEqual(55);
  });
});
