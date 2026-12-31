import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { LIVE_ID, mockLiveApi, type LiveApi } from './liveApiMock';
import { importRoutes, openRoutes } from './support';

type Win = {
  gps: { lng: number; lat: number; speed: number };
  shared?: { title?: string; text?: string; url?: string };
  copied?: string;
  notified?: { title: string; body?: string }[];
};

async function violations(page: Page): Promise<string[]> {
  await page.waitForTimeout(600);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('.maplibregl-ctrl, .maplibregl-canvas').analyze();
  return result.violations.map((v) => `${v.id} (${v.impact}) : ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

async function smallTargets(page: Page): Promise<string[]> {
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]), select, textarea, [role=switch]')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || el.closest('.maplibregl-ctrl, [aria-hidden="true"]')) continue;
      if (r.width < 43.5 || r.height < 43.5) found.push(`${el.tagName.toLowerCase()} « ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40)} » ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return found;
  });
}

// Presse-papiers et feuille de partage espions : ce qui serait envoyé se lit dans window.copied et window.shared.
async function spyOnSharing(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Win;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => ((w.copied = text), Promise.resolve()) }, configurable: true });
    Object.defineProperty(navigator, 'share', { value: (data: Win['shared']) => ((w.shared = data), Promise.resolve()), configurable: true });
  });
}

const read = <K extends keyof Win>(page: Page, key: K) => page.evaluate((k) => (window as unknown as Win)[k], key);

test.describe('lien de position', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    await spyOnSharing(page);
  });

  const link = (patch = '') => `/live.html#pos=47.1368,7.2476,8,${Math.round((Date.now() - 5 * 60_000) / 1000)}${patch}`;

  test('ouvre une carte Groad avec la position, l’heure et un itinéraire', async ({ page }) => {
    await page.goto(link(`&n=${encodeURIComponent('Clément')}`));
    await expect(page.getByRole('heading', { name: 'Position de Clément' })).toBeVisible();
    await expect(page.getByText(/Relevée à \d{2}:\d{2} \(il y a [56] min\)/)).toBeVisible();
    await expect(page.getByText(/Précision ±8 m/)).toBeVisible();
    await expect(page.getByText('47.13680, 7.24760')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Itinéraire' })).toHaveAttribute('href', /destination=47\.13680,7\.24760/);
    await expect(page.getByRole('link', { name: 'Ouvrir dans OpenStreetMap' })).toHaveAttribute('href', /mlat=47\.13680&mlon=7\.24760/);
    await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
    // La carte remplit l'écran : sans hauteur, elle serait invisible alors que son canevas existe.
    expect((await page.getByRole('application', { name: 'Carte de la position partagée' }).boundingBox())!.height).toBeGreaterThan(300);
    // La page n'embarque pas l'application.
    await expect(page.getByRole('button', { name: 'Mes parcours' })).toHaveCount(0);
  });

  test('copie les coordonnées', async ({ page }) => {
    await page.goto(link());
    await expect(page.getByRole('heading', { name: 'Position partagée' })).toBeVisible();
    await page.getByRole('button', { name: 'Copier les coordonnées' }).click();
    await expect(page.getByRole('button', { name: 'Copié' })).toBeVisible();
    expect(await read(page, 'copied')).toBe('47.13680, 7.24760');
  });

  test('prévient quand la position est ancienne', async ({ page }) => {
    await page.goto(`/live.html#pos=47.1368,7.2476,8,${Math.round((Date.now() - 2 * 3_600_000) / 1000)}`);
    await expect(page.getByText(/Cette position est ancienne/)).toBeVisible();
    await expect(page.getByText(/pas un suivi en direct/)).toBeVisible();
  });

  test('un lien de position faux est refusé', async ({ page }) => {
    await page.goto('/live.html#pos=200,7');
    await expect(page.getByRole('heading', { name: 'Lien de suivi invalide' })).toBeVisible();
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`accessibilité, thème ${scheme}`, async ({ page, isMobile }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(link('&n=Clement'));
      await expect(page.getByRole('heading', { name: 'Position de Clement' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      if (isMobile) expect(await smallTargets(page)).toEqual([]);
    });
  }

  test.describe('depuis l’application', () => {
    test.use({ permissions: ['geolocation'], geolocation: { latitude: 47.1368, longitude: 7.2476, accuracy: 8 } });

    test('« Partager ma position » envoie un lien qui s’ouvre dans Groad', async ({ page, isMobile }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Ma position', exact: true }).click();
      const gps = page.getByRole('region', { name: 'Données GPS' });
      await expect(gps).toBeVisible();
      // Sur téléphone, les données GPS sont repliées.
      if (isMobile) await gps.getByRole('button', { name: /Afficher les données GPS/ }).click();
      const share = gps.getByRole('button', { name: 'Partager ma position' });
      await expect(share).toBeEnabled({ timeout: 20_000 });
      await share.click();
      await expect.poll(() => read(page, 'shared')).toBeTruthy();
      const shared = (await read(page, 'shared'))!;
      const url = /(http:\/\/127\.0\.0\.1:4303\/live\.html#pos=\S+)/.exec(shared.text ?? '')?.[1];
      expect(url).toMatch(/#pos=47\.1368\d?,7\.2476\d?,\d+,\d{10}&n=Testeur$/);
      expect(shared.text).toContain('Coordonnées : 47.1368');
      // Le lien Groad vient en premier ; seule une adresse de secours mentionne une autre carte.
      expect(shared.text).not.toMatch(/openstreetmap/i);
      expect(shared.text).toContain("Si le lien ne s'ouvre pas : https://maps.google.com/?q=47.1368");
      await page.goto(url!);
      await expect(page.getByRole('heading', { name: 'Position de Testeur' })).toBeVisible();
      await expect(page.getByText(/Relevée à \d{2}:\d{2}/)).toBeVisible();
    });
  });
});

test.describe('suivi du trajet sur la page de suivi', () => {
  let api: LiveApi;
  const url = `/live.html#${LIVE_ID}`;
  // Environ 1,5 km vers l'est.
  const ROUTE: [number, number][] = [[7.2, 47.2], [7.21, 47.2], [7.22, 47.2]];
  const at = (lng: number, speed: number | null = 10) => ({ lng, lat: 47.2, accuracy: 8, speed, heading: 90, at: Date.now() });

  test.beforeEach(async ({ page }) => {
    await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    api = await mockLiveApi(page);
    api.name = 'Balade du Jura';
    api.route = ROUTE;
    api.position = at(7.21);
  });

  test('montre l’avancement, l’heure d’arrivée estimée et la distance restante', async ({ page }) => {
    await page.goto(url);
    const trip = page.getByRole('group', { name: 'Avancement du trajet' });
    await expect(trip).toBeVisible();
    expect((await page.getByRole('application', { name: 'Carte de la position suivie' }).boundingBox())!.height).toBeGreaterThan(300);
    await expect(trip).toContainText('Arrivée estimée');
    await expect(trip).toContainText(/\d{2}:\d{2}/);
    await expect(trip).toContainText(/dans 1 min/);
    await expect(trip).toContainText(/7\d\d m/);
    await expect(trip.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    await expect(trip).toContainText(/parcourus sur 1,5 km \(50 %\)/);
    await expect(page.getByRole('button', { name: 'Me prévenir à l’arrivée' })).toBeVisible();
  });

  test('n’invente pas d’heure d’arrivée tant que la personne ne roule pas', async ({ page }) => {
    api.position = at(7.2, 0);
    await page.goto(url);
    const trip = page.getByRole('group', { name: 'Avancement du trajet' });
    await expect(trip).toBeVisible();
    await expect(trip).toContainText(/Arrivée estimée\s*—/);
    await expect(trip.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });

  test('sans tracé partagé, la page ne montre pas d’avancement', async ({ page }) => {
    api.route = null;
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'Balade du Jura' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Avancement du trajet' })).toHaveCount(0);
  });

  test('annonce l’arrivée, et la garde quand le partage s’arrête', async ({ page }) => {
    api.position = at(7.2195);
    await page.goto(url);
    const arrived = page.getByRole('status').filter({ hasText: 'Arrivé à destination' });
    await expect(arrived).toBeVisible();
    await expect(page.getByRole('group', { name: 'Avancement du trajet' })).toHaveCount(0);
    await expect(page).toHaveTitle(/Arrivé à destination · Balade du Jura/);

    // À la fin du partage, le tracé et la position disparaissent du serveur : la page se souvient de l'arrivée.
    api.ended = true;
    api.position = null;
    api.route = null;
    await expect(page.getByText('Arrivé à destination : le partage est terminé.')).toBeVisible({ timeout: 20_000 });
  });

  test('un partage terminé en route est un trajet terminé, pas une arrivée', async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole('group', { name: 'Avancement du trajet' })).toBeVisible();
    api.ended = true;
    api.position = null;
    api.route = null;
    await expect(page.getByRole('status').filter({ hasText: 'Trajet terminé' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Le partage est terminé.')).toBeVisible();
  });

  test('« Me prévenir à l’arrivée » déclenche une notification à l’arrivée', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as Win;
      w.notified = [];
      class FakeNotification {
        static permission = 'granted';
        static requestPermission = () => Promise.resolve('granted');
        constructor(title: string, options?: { body?: string }) {
          w.notified!.push({ title, body: options?.body });
        }
      }
      Object.defineProperty(window, 'Notification', { value: FakeNotification, configurable: true });
    });
    await page.goto(url);
    await page.getByRole('button', { name: 'Me prévenir à l’arrivée' }).click();
    await expect(page.getByRole('button', { name: 'Alerte d’arrivée activée' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(/Une notification vous prévient/)).toBeVisible();
    expect(await read(page, 'notified')).toEqual([]);

    api.position = at(7.2199);
    await expect.poll(() => read(page, 'notified'), { timeout: 20_000 }).toEqual([{ title: 'Arrivé à destination', body: 'Balade du Jura' }]);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`accessibilité du suivi de trajet, thème ${scheme}`, async ({ page, isMobile }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(url);
      await expect(page.getByRole('group', { name: 'Avancement du trajet' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      if (isMobile) expect(await smallTargets(page)).toEqual([]);
    });
  }
});

test.describe('partager un trajet depuis l’application', () => {
  const STAGE = { name: 'Boucle du test', from: [7.2, 47.2] as [number, number], to: [7.22, 47.2] as [number, number] };

  test('un parcours se partage d’un geste depuis « Mes parcours »', async ({ page }) => {
    await spyOnSharing(page);
    await page.goto('/');
    await importRoutes(page, [STAGE]);
    await openRoutes(page);
    await page.getByRole('button', { name: 'Partager le parcours' }).click();
    await expect.poll(() => read(page, 'shared')).toBeTruthy();
    const shared = (await read(page, 'shared'))!;
    expect(shared.title).toBe('Boucle du test');
    expect(shared.text).toBe('Boucle du test — parcours Groad');
    expect(shared.url).toMatch(/^http:\/\/127\.0\.0\.1:4303\/#r1=[A-Za-z0-9_-]+$/);

    // Le lien rouvre le parcours chez le destinataire, avec l'écran de confirmation habituel.
    await page.goto(shared.url!);
    await expect(page.getByRole('dialog', { name: 'Importer un parcours' })).toBeVisible();
  });

  test('sans feuille de partage, le lien est copié', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as Win;
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => ((w.copied = text), Promise.resolve()) }, configurable: true });
    });
    await page.goto('/');
    await importRoutes(page, [STAGE]);
    await openRoutes(page);
    await page.getByRole('button', { name: 'Partager le parcours' }).click();
    await expect(page.getByText('Lien du parcours copié : collez-le dans votre messagerie.')).toBeVisible();
    expect(await read(page, 'copied')).toMatch(/^Boucle du test — parcours Groad\nhttp:\/\/127\.0\.0\.1:4303\/#r1=/);
  });
});

test.describe('trajet partagé en direct jusqu’à l’arrivée', () => {
  const STAGE = { name: 'Boucle du test', from: [7.2, 47.2] as [number, number], to: [7.22, 47.2] as [number, number] };

  test('le partage s’arrête à l’arrivée et un message « Bien arrivé » est prêt', async ({ page, isMobile }) => {
    test.setTimeout(120_000);
    await page.clock.install();
    await spyOnSharing(page);
    // Position GPS déplaçable : le test la fait avancer jusqu'à l'arrivée.
    await page.addInitScript(([lng, lat]) => {
      const w = window as unknown as Win;
      w.gps = { lng, lat, speed: 10 };
      const position = () => ({ coords: { latitude: w.gps.lat, longitude: w.gps.lng, accuracy: 8, altitude: 430, altitudeAccuracy: 5, heading: 90, speed: w.gps.speed }, timestamp: Date.now() }) as unknown as GeolocationPosition;
      navigator.geolocation.watchPosition = (ok) => {
        setTimeout(() => ok(position()), 30);
        window.setInterval(() => ok(position()), 1000);
        return 1;
      };
      navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok(position()), 30);
      navigator.geolocation.clearWatch = () => {};
    }, STAGE.from);
    const api = await mockLiveApi(page);

    await page.goto('/');
    await importRoutes(page, [STAGE]);
    await openRoutes(page);
    await page.getByText(STAGE.name).first().click();
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    // Le panneau se charge à la demande : on l'attend avant de chercher son bouton d'agrandissement.
    await expect(page.getByRole('button', { name: 'Arrêter la navigation' })).toBeVisible();
    const expand = page.getByRole('button', { name: 'Agrandir le panneau de navigation' });
    if (await expand.isVisible()) await expand.click();

    // Un seul bouton : le partage démarre aussitôt avec le tracé, sans formulaire.
    if (isMobile) {
      await page.getByRole('button', { name: 'Options de navigation' }).click();
      await page.getByRole('group', { name: 'Options de navigation' }).getByRole('button', { name: 'Partager mon trajet' }).click();
    } else {
      await page.getByRole('button', { name: 'Partager mon trajet' }).click();
    }
    const panel = page.getByRole('dialog', { name: 'Suivi en direct' });
    await expect(panel.getByRole('textbox', { name: 'Lien de suivi' })).toHaveValue(`http://127.0.0.1:4303/live.html#${LIVE_ID}`);
    await expect(panel).toContainText('arrêt automatique à l’arrivée');
    expect(api.created[0].name).toBe(STAGE.name);
    expect(api.created[0].route!.length).toBeGreaterThan(1);

    // Le message qui accompagne le lien annonce le trajet et l'heure d'arrivée prévue.
    await panel.getByRole('button', { name: 'Envoyer le lien' }).click();
    await expect.poll(() => read(page, 'shared')).toBeTruthy();
    expect((await read(page, 'shared'))!.text).toMatch(/^Boucle du test : suivez mon trajet en direct, arrivée prévue vers \d{2}:\d{2}$/);

    await panel.getByRole('button', { name: 'Fermer', exact: true }).click();

    // L'arrêt du partage est une bulle à part, à côté de celle de la navigation.
    const nav = page.getByRole('region', { name: 'Navigation' });
    const stopShare = (await nav.getByRole('button', { name: 'Arrêter le partage de position' }).boundingBox())!;
    const stopNav = (await nav.getByRole('button', { name: 'Arrêter la navigation' }).boundingBox())!;
    expect(Math.abs(stopShare.y + stopShare.height / 2 - (stopNav.y + stopNav.height / 2))).toBeLessThan(8);
    expect(stopShare.x + stopShare.width).toBeLessThanOrEqual(stopNav.x);

    await page.evaluate((to) => {
      (window as unknown as Win).gps.lng = to;
    }, STAGE.to[0]);
    await expect(page.getByText('Vous êtes arrivé', { exact: true })).toBeVisible({ timeout: 30_000 });
    // La dernière position part tout de suite : les proches voient l'arrivée.
    await expect.poll(() => api.puts.at(-1)?.body.position?.lng ?? 0, { timeout: 30_000 }).toBeGreaterThan(7.2195);
    expect(api.deletes).toHaveLength(0);

    // À l'arrivée, un message « Bien arrivé » se prépare pour la messagerie de son choix.
    await page.getByRole('button', { name: 'Prévenir un proche de mon arrivée' }).click();
    await expect.poll(() => read(page, 'shared')).toMatchObject({ title: 'Bien arrivé' });
    expect((await read(page, 'shared'))!.text).toMatch(/^Bien arrivé à \d{2}:\d{2} \(Boucle du test\)\.$/);

    // Le partage s'arrête de lui-même peu après.
    await page.clock.runFor(31_000);
    await expect.poll(() => api.deletes.length, { timeout: 30_000 }).toBe(1);
    await expect(page.getByText('Vous êtes arrivé : le partage en direct s’est arrêté.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Partage en direct' })).toHaveCount(0);
  });

  test('un partage déjà démarré reçoit le tracé quand on partage depuis la navigation, avec le même lien', async ({ page, isMobile }) => {
    await spyOnSharing(page);
    await page.addInitScript(([lng, lat]) => {
      const position = () => ({ coords: { latitude: lat, longitude: lng, accuracy: 8, altitude: 430, altitudeAccuracy: 5, heading: 90, speed: 10 }, timestamp: Date.now() }) as unknown as GeolocationPosition;
      navigator.geolocation.watchPosition = (ok) => {
        setTimeout(() => ok(position()), 30);
        window.setInterval(() => ok(position()), 1000);
        return 1;
      };
      navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok(position()), 30);
      navigator.geolocation.clearWatch = () => {};
    }, STAGE.from);
    const api = await mockLiveApi(page);

    await page.goto('/');
    await page.getByRole('button', { name: 'Outils', exact: true }).click();
    await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Suivi en direct/ }).click();
    const panel = page.getByRole('dialog', { name: 'Suivi en direct' });
    await panel.getByRole('button', { name: 'Démarrer le partage en direct' }).click();
    await expect(panel.getByRole('textbox', { name: 'Lien de suivi' })).toBeVisible();
    expect(api.created[0].route).toBeNull();
    await panel.getByRole('button', { name: 'Fermer', exact: true }).click();

    await importRoutes(page, [STAGE]);
    await openRoutes(page);
    await page.getByText(STAGE.name).first().click();
    await page.getByRole('button', { name: 'Démarrer la navigation' }).click();
    await expect(page.getByRole('button', { name: 'Arrêter la navigation' })).toBeVisible();
    const expand = page.getByRole('button', { name: 'Agrandir le panneau de navigation' });
    if (await expand.isVisible()) await expand.click();
    if (isMobile) {
      await page.getByRole('button', { name: 'Options de navigation' }).click();
      await page.getByRole('group', { name: 'Options de navigation' }).getByRole('button', { name: 'Partager mon trajet' }).click();
    } else {
      await page.getByRole('button', { name: 'Partager mon trajet' }).click();
    }
    await expect.poll(() => api.puts.some((p) => (p.body.route?.length ?? 0) > 1), { timeout: 30_000 }).toBe(true);
    expect(api.created).toHaveLength(1);
    await expect(page.getByRole('dialog', { name: 'Suivi en direct' })).toContainText('arrêt automatique à l’arrivée');
  });
});
