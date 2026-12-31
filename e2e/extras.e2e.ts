import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { FIX, LIVE_ID, mockGps, mockLiveApi } from './liveApiMock';
import { copied, importRoutes, importSampleTrack, openRoutes, shareAction, spyClipboard, TRIP_STAGES } from './support';

const A = 'A'.repeat(22);
const B = 'B'.repeat(22);

async function violations(page: Page): Promise<string[]> {
  await page.waitForTimeout(600);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'));
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('.maplibregl-ctrl, .maplibregl-canvas').analyze();
  return result.violations.map((v) => `${v.id} (${v.impact}) : ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

async function openToolsTile(page: Page, tile: RegExp, dialog: string) {
  await page.getByRole('button', { name: 'Outils', exact: true }).click();
  await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: tile }).click();
  const panel = page.getByRole('dialog', { name: dialog });
  await expect(panel).toBeVisible();
  return panel;
}

test.describe('sécurité', () => {
  test('les outils proposent Sécurité et Cartes hors ligne', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Outils', exact: true }).click();
    const tools = page.getByRole('dialog', { name: 'Outils' });
    await expect(tools.getByRole('button', { name: /^Sécurité/ })).toBeVisible();
    await expect(tools.getByRole('button', { name: /^Cartes hors ligne/ })).toBeVisible();
  });

  test('contact, minuterie de retour, essai de l\'alerte puis demande d\'aide avec le message prêt', async ({ page }) => {
    await mockGps(page);
    await mockLiveApi(page);
    await page.goto('/');
    const panel = await openToolsTile(page, /^Sécurité/, 'Sécurité');
    await expect(panel.getByRole('switch', { name: /Détection de chute/ })).toHaveAttribute('aria-checked', 'false');

    await panel.getByLabel('Votre nom (dans le message)').fill('Marie');
    await panel.getByLabel('Nom du contact').fill('Paul');
    await panel.getByLabel('Téléphone du contact').fill('+41 79 123 45 67');
    await panel.getByLabel('Téléphone du contact').fill('12');
    await expect(panel.getByText('Numéro invalide : au moins 6 chiffres.')).toBeVisible();
    await panel.getByLabel('Téléphone du contact').fill('+41 79 123 45 67');

    await panel.getByRole('button', { name: 'Dans 1 h' }).click();
    await expect(panel.getByText(/Retour annoncé à/)).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Je suis rentré' })).toBeVisible();
    expect(await violations(page)).toEqual([]);

    // Essai : le compte à rebours s'affiche, « Je vais bien » l'arrête.
    await panel.getByRole('button', { name: "Essayer l'alerte" }).click();
    const alert = page.getByRole('alertdialog');
    await expect(alert.getByRole('heading', { name: /Demande d'aide \(essai\)/ })).toBeVisible();
    await expect(alert.getByRole('timer')).toContainText(/\d+ s/);
    expect(await violations(page)).toEqual([]);
    await alert.getByRole('button', { name: 'Je vais bien' }).click();
    await expect(alert).toBeHidden();

    // Demande d'aide : l'alarme est prête tout de suite, avec les numéros d'urgence et le contact.
    await panel.getByRole('button', { name: 'Demander de l’aide' }).click();
    await expect(alert.getByRole('link', { name: /112/ })).toHaveAttribute('href', 'tel:112');
    await expect(alert.getByRole('link', { name: /Appeler Paul/ })).toHaveAttribute('href', 'tel:+41791234567');
    await expect(alert.getByRole('link', { name: 'SMS' })).toHaveAttribute('href', /^sms:\+41791234567[?&]body=/);
    await expect(alert.getByRole('region', { name: "Message d'alerte" })).toContainText("Marie demande de l'aide.");
    // Le suivi en direct démarre tout seul : le lien est dans le message.
    await expect(alert.getByRole('region', { name: "Message d'alerte" })).toContainText(`live.html#${LIVE_ID}`);
    expect(await violations(page)).toEqual([]);
    await alert.getByRole('button', { name: /Arrêter l’alarme/ }).click();
    await expect(alert).toBeHidden();
  });

  test('l\'alerte propose les numéros d\'urgence du pays choisi dans les paramètres', async ({ page }) => {
    await mockGps(page);
    await mockLiveApi(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Paramètres' }).click();
    const settings = page.getByRole('dialog', { name: 'Paramètres' });
    await settings.getByLabel("Pays d'origine").selectOption('GB');
    await expect(settings.getByText(/Numéros d'urgence : 999, 112\./)).toBeVisible();
    // Le réglage est conservé : le panneau de sécurité se rouvre avec le pays choisi.
    await page.reload();
    const panel = await openToolsTile(page, /^Sécurité/, 'Sécurité');
    await panel.getByLabel('Votre nom (dans le message)').fill('Marie');
    await panel.getByRole('button', { name: 'Demander de l’aide' }).click();
    const alert = page.getByRole('alertdialog');
    await expect(alert.getByRole('link', { name: /999/ })).toHaveAttribute('href', 'tel:999');
    await expect(alert.getByRole('link', { name: /112/ })).toHaveAttribute('href', 'tel:112');
    await expect(alert.getByText(/Numéros pour : Royaume-Uni/)).toBeVisible();
    await expect(alert.getByRole('region', { name: "Message d'alerte" })).toContainText('alertez les secours (999)');
    expect(await violations(page)).toEqual([]);
    await alert.getByRole('button', { name: /Arrêter l’alarme/ }).click();
    await expect(alert).toBeHidden();
  });

  test('l\'heure de retour est transmise au suivi en direct', async ({ page }) => {
    await mockGps(page);
    const api = await mockLiveApi(page);
    await page.goto('/');
    const live = await openToolsTile(page, /^Suivi en direct/, 'Suivi en direct');
    await live.getByRole('button', { name: 'Démarrer le partage en direct' }).click();
    await expect(live.getByRole('textbox', { name: 'Lien de suivi' })).toBeVisible();

    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    const panel = await openToolsTile(page, /^Sécurité/, 'Sécurité');
    await panel.getByRole('button', { name: 'Dans 2 h' }).click();
    await expect.poll(() => api.puts.some((p) => typeof (p.body as { returnBy?: unknown }).returnBy === 'number'), { timeout: 15_000 }).toBe(true);
    await panel.getByRole('button', { name: 'Je suis rentré' }).click();
    await expect.poll(() => api.puts.some((p) => (p.body as { returnBy?: unknown }).returnBy === null), { timeout: 15_000 }).toBe(true);
  });
});

test.describe('cartes hors ligne par zone', () => {
  test('le panneau estime la zone choisie et liste les zones', async ({ page }) => {
    await page.goto('/');
    const panel = await openToolsTile(page, /^Cartes hors ligne/, 'Cartes hors ligne');
    await expect(panel.getByText('Aucune zone téléchargée.')).toBeVisible();
    await expect(panel.getByText(/Centre : \d/)).toBeVisible();
    const estimate = panel.getByText(/≈ \d+ tuiles, ≈/);
    await expect(estimate).toBeVisible();
    const small = (await estimate.textContent()) ?? '';
    await panel.getByRole('radio', { name: '30 km' }).click();
    await expect(estimate).not.toHaveText(small);
    await expect(panel.getByRole('button', { name: 'Télécharger la zone' })).toBeEnabled();
    expect(await violations(page)).toEqual([]);
  });
});

test.describe('langues', () => {
  test('passer en allemand traduit la barre du bas et les réglages, et le choix persiste', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Paramètres' }).click();
    await page.getByRole('radio', { name: 'Deutsch' }).click();
    await expect(page.getByRole('dialog', { name: 'Einstellungen' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    // Sur téléphone, la barre du bas se cache tant qu'un panneau est ouvert.
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Zu einem Ziel navigieren' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: 'Zu einem Ziel navigieren' })).toBeVisible();

    await page.getByRole('button', { name: 'Einstellungen' }).click();
    await page.getByRole('radio', { name: 'Français' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Naviguer vers une destination' })).toBeVisible();
  });
});

test.describe('sortie de groupe', () => {
  test('les liens collés placent les membres sur la carte, avec leur retard éventuel', async ({ page }) => {
    await mockGps(page);
    await page.route(/\/api\/live\?ids=/, (route) => {
      const now = Date.now();
      const share = (name: string, lat: number, returnBy: number | null) => ({
        name,
        route: null,
        position: { lng: FIX.lng, lat, accuracy: 6, speed: 5, heading: 0, at: now - 4000 },
        returnBy,
        ended: false,
        startedAt: now - 60_000,
        updatedAt: now - 4000,
        now,
      });
      return route.fulfill({ json: { now, shares: { [A]: share('Anne', FIX.lat + 0.01, null), [B]: share('Bruno', FIX.lat + 0.05, now - 5 * 60_000) } } });
    });
    await page.goto('/');
    // Le GPS doit tourner pour que les distances soient connues.
    await page.getByRole('button', { name: 'Ma position', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Données GPS' })).toBeVisible();
    const panel = await openToolsTile(page, /^Suivi en direct/, 'Suivi en direct');
    const field = panel.getByPlaceholder('Coller un lien de suivi');
    await field.fill('rien de reconnaissable');
    await panel.getByRole('button', { name: 'Ajouter' }).click();
    await expect(panel.getByText('Aucun lien de suivi reconnu dans ce texte.')).toBeVisible();

    await field.fill(`https://exemple.test/live.html#${A}`);
    await panel.getByRole('button', { name: 'Ajouter' }).click();
    await field.fill(`Bruno : https://exemple.test/live.html#${B}`);
    await panel.getByRole('button', { name: 'Ajouter' }).click();

    await expect(panel.getByText('Anne', { exact: true })).toBeVisible();
    await expect(panel.getByText('Bruno', { exact: true })).toBeVisible();
    await expect(panel.getByText(/Heure de retour dépassée de [56] min/)).toBeVisible();
    await expect(panel.getByText(/Le plus éloigné : Bruno/)).toBeVisible();
    await expect(page.getByRole('img', { name: 'Anne' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Copier le lien du groupe' })).toBeVisible();

    // Les membres sont gardés : ils reviennent après un rechargement.
    await page.reload();
    const again = await openToolsTile(page, /^Suivi en direct/, 'Suivi en direct');
    await expect(again.getByText('Bruno', { exact: true })).toBeVisible();
    await again.getByRole('button', { name: 'Retirer Bruno' }).click();
    await expect(again.getByText('Bruno', { exact: true })).toHaveCount(0);
  });
});

test.describe('synchronisation chiffrée', () => {
  test('le code reste masqué, la sauvegarde part chiffrée et se récupère avec le même code', async ({ page }) => {
    test.setTimeout(120_000);
    let stored: { auth: string | undefined; body: { iv: string; data: string; version: number } } | null = null;
    await page.route('**/api/sync/*', async (route) => {
      const request = route.request();
      if (request.method() === 'PUT') {
        stored = { auth: request.headers()['authorization'], body: request.postDataJSON() };
        return route.fulfill({ status: 200, json: { updatedAt: Date.now() } });
      }
      if (request.method() === 'GET') return stored ? route.fulfill({ json: { ...stored.body, updatedAt: Date.now() } }) : route.fulfill({ status: 404, json: {} });
      return route.fulfill({ status: 204 });
    });
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    // Une trace affichée range les boutons de la carte dans le menu « Outils de la carte » sur téléphone.
    const settingsButton = page.getByRole('button', { name: 'Paramètres', exact: true });
    if (!(await settingsButton.isVisible())) await page.getByRole('button', { name: 'Outils de la carte' }).click();
    await settingsButton.click();
    const settings = page.getByRole('dialog', { name: 'Paramètres' });

    await settings.getByRole('button', { name: 'Créer un code de synchronisation' }).click();
    await expect(settings.getByText(/^•{5}-•{5}-•{5}-•{5}$/)).toBeVisible();
    await settings.getByRole('button', { name: 'Afficher le code' }).click();
    await expect(settings.getByText(/^[A-HJKMNP-Z2-9]{5}(-[A-HJKMNP-Z2-9]{5}){3}$/)).toBeVisible();
    expect(await violations(page)).toEqual([]);

    await settings.getByRole('button', { name: 'Envoyer', exact: true }).click();
    await expect(settings.getByText('Sauvegarde envoyée.')).toBeVisible({ timeout: 60_000 });
    expect(stored).not.toBeNull();
    expect(stored!.auth).toMatch(/^Bearer [A-Za-z0-9_-]{43}$/);
    expect(stored!.body.iv).toMatch(/^[A-Za-z0-9+/]{16}$/);
    // Chiffré : ni le format de sauvegarde ni le nom de la trace n'apparaissent en clair.
    const plain = Buffer.from(stored!.body.data, 'base64').toString('latin1');
    expect(plain).not.toContain('groad-backup');
    expect(plain).not.toContain('Sortie E2E');

    await settings.getByRole('button', { name: 'Récupérer', exact: true }).click();
    const review = page.getByRole('dialog', { name: 'Restaurer une sauvegarde' });
    await expect(review).toBeVisible({ timeout: 60_000 });
    await expect(review).toContainText(/1 trace/);
  });
});

test.describe('export FIT', () => {
  test('une trace s\'exporte en fichier FIT valide', async ({ page }) => {
    await page.goto('/');
    await importSampleTrack(page);
    await page.getByText('Sortie E2E').first().click();
    const share = page.getByRole('button', { name: 'Partager ou exporter' });
    await share.scrollIntoViewIfNeeded();
    await share.click();
    await expect(page.getByRole('link', { name: /^Strava/ })).toHaveAttribute('href', 'https://www.strava.com/upload/select');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /^Partager/ })).toHaveCount(0);
    await expect(share).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), shareAction(page, /^Fichier FIT/)]);
    expect(download.suggestedFilename()).toMatch(/\.fit$/);
    const bytes = await (await import('node:fs/promises')).readFile((await download.path())!);
    expect(bytes[0]).toBe(14);
    expect(bytes.subarray(8, 12).toString('ascii')).toBe('.FIT');
    expect(bytes.readUInt32LE(4) + 16).toBe(bytes.length);
  });

  test('un parcours se partage par lien ou QR code depuis un seul bouton', async ({ page }) => {
    await spyClipboard(page);
    await page.goto('/');
    await importRoutes(page, TRIP_STAGES.slice(0, 1));
    await openRoutes(page);
    await page.getByText('Jura nord').first().click();
    await expect(page.getByRole('button', { name: 'Partager ou exporter' })).toHaveCount(1);

    await shareAction(page, /^Copier le lien/);
    await expect.poll(() => copied(page)).toContain('#r1=');

    await page.getByRole('button', { name: 'Partager ou exporter' }).click();
    const dialog = page.getByRole('dialog', { name: /^Partager/ });
    await dialog.getByRole('button', { name: /^QR code/ }).click();
    await expect(dialog.getByRole('img', { name: 'QR code du parcours' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Retour' }).click();
    await expect(dialog.getByRole('button', { name: /^Fichier GPX/ })).toBeVisible();
    await dialog.getByRole('button', { name: 'Fermer' }).click();
    await expect(dialog).toHaveCount(0);
  });
});
