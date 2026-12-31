import { expect, test, type Page } from '@playwright/test';

// Position simulée près de la Zytglogge de Berne (origine du système suisse : 2'600'000 / 1'200'000).
const FIX = { lat: 46.951083, lng: 7.438632 };

async function mockGps(page: Page): Promise<void> {
  await page.addInitScript(({ lat, lng }) => {
    const position = () => ({ coords: { latitude: lat, longitude: lng, accuracy: 8, altitude: 812, altitudeAccuracy: 5, heading: null, speed: 0 }, timestamp: Date.now() }) as unknown as GeolocationPosition;
    navigator.geolocation.watchPosition = (ok) => {
      setTimeout(() => ok(position()), 30);
      window.setInterval(() => ok(position()), 1000);
      return 1;
    };
    navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok(position()), 30);
    navigator.geolocation.clearWatch = () => {};
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => ((window as unknown as { copied?: string }).copied = text, Promise.resolve()) }, configurable: true });
  }, FIX);
}

const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied?: string }).copied ?? '');

async function openTools(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Outils', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Outils' })).toBeVisible();
}

async function openCoords(page: Page): Promise<void> {
  await openTools(page);
  await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Coordonnées/ }).click();
}

test.describe('outils de terrain', () => {
  test("le panneau Outils propose toutes les fonctions, le retour au départ attend un trajet", async ({ page }) => {
    await page.goto('/');
    await openTools(page);
    const tools = page.getByRole('dialog', { name: 'Outils' });
    const names = ['Suivi en direct', 'Sécurité', 'Retour au départ', 'Garage', 'Cartes hors ligne', 'Coordonnées', 'Mesurer', 'Inclinomètre', 'Statistiques', 'Suggestions', 'Aide'];
    for (const name of names) {
      await expect(tools.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible();
    }
    // « Marquer ici » est déjà sur la carte ; les outils vont du plus utile au moins utile, de haut en bas.
    await expect(tools.getByRole('button', { name: /^Marquer ici/ })).toHaveCount(0);
    const tops = await Promise.all(names.map(async (name) => (await tools.getByRole('button', { name: new RegExp(`^${name}`) }).boundingBox())!.y));
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    await expect(tools.getByRole('button', { name: /^Retour au départ/ })).toBeDisabled();
  });

  test('les coordonnées de la position sont affichées en WGS84, LV95 et plus code, et copiables', async ({ page }) => {
    await mockGps(page);
    await page.goto('/');
    await openCoords(page);
    const dialog = page.getByRole('dialog', { name: 'Coordonnées' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('coord-wgs84')).toHaveText('46.95108, 7.43863');
    await expect(dialog.getByTestId('coord-lv95')).toHaveText(/^2'(600'00|599'99)\d \/ 1'(200'00|199'99)\d$/);
    await expect(dialog.getByTestId('coord-pluscode')).toHaveText(/^[0-9A-Z]{8}\+[0-9A-Z]{2,3}$/);
    await expect(dialog.getByText(/Précision ±8 m/)).toBeVisible();

    await dialog.getByRole('button', { name: /^Copier : WGS84 · degrés décimaux/ }).click();
    await expect.poll(() => copied(page)).toBe('46.95108, 7.43863');
    await dialog.getByRole('button', { name: 'Copier le message' }).click();
    await expect.poll(() => copied(page)).toContain('46.95108, 7.43863');
  });

  test('la recherche par coordonnées reconnaît les systèmes et pose le point sur la carte', async ({ page }) => {
    await page.goto('/');
    await openCoords(page);
    const dialog = page.getByRole('dialog', { name: 'Coordonnées' });
    const field = dialog.getByLabel('Coordonnées à chercher');

    await field.fill('46.9511 7.4386');
    await expect(dialog.getByText(/WGS84.* reconnu/)).toBeVisible();
    await field.fill("2'600'000 / 1'200'000");
    await expect(dialog.getByText(/LV95.* reconnu/)).toBeVisible();
    await expect(dialog.getByText(/46\.95\d+, 7\.43\d+/).last()).toBeVisible();
    await field.fill('bonjour');
    await expect(dialog.getByText('Format non reconnu.')).toBeVisible();

    await field.fill('46.9511, 7.4386');
    await dialog.getByRole('button', { name: 'Voir sur la carte' }).click();
    await expect(dialog.getByRole('button', { name: 'Retirer le point de la carte' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Retirer le point de la carte' }).click();
    await expect(dialog.getByRole('button', { name: 'Retirer le point de la carte' })).toHaveCount(0);
  });

  test('« Marquer ici » pose un repère à la position GPS, qui se qualifie et se conserve', async ({ page }) => {
    await mockGps(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Couches cartographiques' }).waitFor();
    await page.getByRole('button', { name: 'Marquer ici' }).first().click();
    // Le premier toucher peut précéder la première position : il demande alors simplement le GPS.
    const card = page.getByRole('region', { name: 'Repère' });
    if (!(await card.isVisible())) {
      await page.waitForTimeout(500);
      await page.getByRole('button', { name: 'Marquer ici' }).first().click();
    }
    await expect(card).toBeVisible();
    await expect(card.getByText(/±8 m/)).toBeVisible();

    await card.getByRole('radio', { name: /Danger/ }).click();
    await expect(card.getByRole('radio', { name: /Danger/ })).toHaveAttribute('aria-checked', 'true');
    await expect(card.getByRole('heading', { name: 'Danger' })).toBeVisible();
    await card.getByLabel('Note du repère').fill('Ravin à gauche');
    await card.getByRole('button', { name: 'Fermer le repère' }).click();
    await expect(card).toHaveCount(0);

    // Le repère est écrit dans la base du profil.
    const stored = await page.evaluate(
      () =>
        new Promise<{ kind: string; note?: string }[]>((resolve, reject) => {
          const open = indexedDB.open('offroad');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const request = db.transaction('marks').objectStore('marks').getAll();
            request.onsuccess = () => resolve(request.result as { kind: string; note?: string }[]);
            request.onerror = () => reject(request.error);
          };
        }),
    );
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ kind: 'danger', note: 'Ravin à gauche' });
  });

  test('sans signal GPS, « Marquer ici » le dit au lieu de poser un repère au hasard', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.geolocation.watchPosition = () => 1;
      navigator.geolocation.getCurrentPosition = () => {};
      navigator.geolocation.clearWatch = () => {};
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Marquer ici' }).first().click();
    await expect(page.getByText(/Position GPS indisponible/)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Repère' })).toHaveCount(0);
  });

  test("l'outil de mesure donne la distance entre des points posés sur la carte", async ({ page }) => {
    await page.goto('/');
    await openTools(page);
    await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Mesurer/ }).click();
    const card = page.getByRole('region', { name: 'Mesure sur la carte' });
    await expect(card).toBeVisible();
    await expect(card.getByText(/point de départ/)).toBeVisible();

    const canvas = page.locator('canvas.maplibregl-canvas');
    const box = (await canvas.boundingBox())!;
    const y = box.y + box.height * 0.55;
    // La carte n'écoute les touchers qu'une fois son style chargé : on retouche tant que le premier point n'est pas posé.
    await expect(async () => {
      await page.mouse.click(box.x + box.width * 0.4, y);
      await expect(card.getByText('Touchez un second point.')).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    await page.mouse.click(box.x + box.width * 0.6, y);
    await expect(card.getByText('Distance', { exact: true })).toBeVisible();
    await expect(card.getByText(/^\d[\d\s.,\u202f\u00a0]*(m|km)$/).first()).toBeVisible();

    await card.getByRole('button', { name: 'Annuler le dernier' }).click();
    await expect(card.getByText('Touchez un second point.')).toBeVisible();
    await card.getByRole('button', { name: 'Terminer la mesure' }).click();
    await expect(card).toHaveCount(0);
  });

  test("l'inclinomètre affiche pente, dévers et cap d'après les capteurs", async ({ page }) => {
    await page.goto('/');
    await openTools(page);
    await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Inclinomètre/ }).click();
    const card = page.getByRole('region', { name: 'Inclinomètre et boussole' });
    await expect(card).toBeVisible();

    // Téléphone presque debout, penché vers l'arrière et de 5° sur le côté droit.
    await page.evaluate(() => {
      const send = () => {
        const event = new Event('deviceorientation') as Event & { alpha: number; beta: number; gamma: number; absolute: boolean };
        Object.assign(event, { alpha: 240, beta: 80, gamma: 30, absolute: true });
        window.dispatchEvent(event);
      };
      (window as unknown as { tiltTimer?: number }).tiltTimer = window.setInterval(send, 150);
    });
    await expect(card.getByText(/Pente/)).toBeVisible();
    await expect(card.getByText(/° (droite|gauche)/)).toBeVisible();
    await expect(card.getByRole('button', { name: 'Mettre à zéro' })).toBeEnabled();

    await card.getByRole('button', { name: 'Mettre à zéro' }).click();
    await expect(card.getByRole('button', { name: 'Retirer le zéro' })).toBeVisible();
    await card.getByRole('radio', { name: /À plat/ }).click();
    await expect(card.getByRole('radio', { name: /À plat/ })).toHaveAttribute('aria-checked', 'true');
    await card.getByRole('button', { name: 'Fermer l’inclinomètre' }).click();
    await expect(card).toHaveCount(0);
  });

  test("le retour au départ se débloque après un trajet et lance le guidage par la trace parcourue", async ({ page }) => {
    // Trajet simulé vers le nord : un point toutes les 150 ms, 25 m d'écart (le temps du fix avance de 5 s à chaque pas).
    await page.addInitScript(({ lat, lng }) => {
      const start = Date.now();
      let step = 0;
      const position = () =>
        ({ coords: { latitude: lat + Math.min(step, 16) * 0.000225, longitude: lng, accuracy: 6, altitude: 800, altitudeAccuracy: 5, heading: 0, speed: 5 }, timestamp: start + Math.min(step, 16) * 5000 }) as unknown as GeolocationPosition;
      navigator.geolocation.watchPosition = (ok) => {
        window.setInterval(() => {
          step += 1;
          ok(position());
        }, 150);
        return 1;
      };
      navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok(position()), 30);
      navigator.geolocation.clearWatch = () => {};
    }, FIX);
    await page.goto('/');
    await openCoords(page); // demande le GPS
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await page.waitForTimeout(3500);
    await openTools(page);
    const back = page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Retour au départ/ });
    await expect(back).toBeEnabled();
    await back.click();
    await expect(page.getByRole('region', { name: 'Navigation' }).or(page.getByRole('region', { name: 'Prochaine étape' })).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Arrêter la navigation|Arrêter$/ }).first()).toBeVisible();
  });

  test('les statistiques et l’entretien : un véhicule, un entretien ajouté puis remis à zéro', async ({ page }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem('offroad:garage')) return;
      const vehicle = { id: 'v-e2e', name: 'Mon Enduro', activity: 'moto', make: 'KTM', model: 'EXC', icon: 'moto', color: '#ea580c' };
      localStorage.setItem('offroad:garage', JSON.stringify({ state: { vehicles: [vehicle], activeId: 'v-e2e' }, version: 2 }));
    });
    await page.goto('/');
    await openTools(page);
    await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Statistiques/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Statistiques et entretien' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Aucune trace enregistrée/)).toBeVisible();
    await expect(dialog.getByText('Mon Enduro').first()).toBeVisible();

    await dialog.getByRole('button', { name: 'Ajouter un entretien' }).click();
    await dialog.getByRole('group', { name: 'Entretiens courants' }).getByRole('button').first().click();
    await expect(dialog.getByRole('progressbar', { name: /^Usure :/ })).toBeVisible();
    await expect(dialog.getByText(/ \/ [\d\s\u202f\u00a0]+ km/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Fait aujourd’hui' }).click();

    // Le suivi est conservé après rechargement.
    await page.reload();
    await openTools(page);
    await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Statistiques/ }).click();
    await expect(page.getByRole('dialog', { name: 'Statistiques et entretien' }).getByRole('progressbar', { name: /^Usure :/ })).toBeVisible();
  });
});
