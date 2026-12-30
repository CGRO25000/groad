import { expect, test, type Page } from '@playwright/test';
import { FIX, LIVE_ID, LIVE_KEY, mockGps } from '../e2e/liveApiMock';
import { trackProblems } from '../e2e/support';

// Service en ligne simulé : l'application a été construite avec cette adresse (scripts/e2e-cloud.mjs), aucun vrai projet Supabase n'est contacté.
const HOST = 'https://groad-test.supabase.co';

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const user = { id: '3f2b6f7e-6a2c-4d7e-9f0b-2c1d6a7b8c90', aud: 'authenticated', role: 'authenticated', email: 'moi@example.org', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const ACCESS = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp: 4_102_444_800 })}.signature`;
const session = { access_token: ACCESS, token_type: 'bearer', expires_in: 3600, refresh_token: 'refresh-e2e', user };

type Call = { body: Record<string, unknown>; auth: string | null };
type Calls = Record<string, Call[]>;
type Reply = unknown | ((body: Record<string, unknown>) => unknown);

// Répond aux fonctions de la base (POST /rest/v1/rpc/<nom>) et garde ce qu'elles ont reçu.
async function mockRpc(page: Page, replies: Record<string, Reply> = {}): Promise<Calls> {
  const calls: Calls = {};
  await page.route(`${HOST}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const fn = new URL(request.url()).pathname.split('/').pop() ?? '';
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    (calls[fn] ??= []).push({ body, auth: request.headers()['authorization'] ?? null });
    const reply = replies[fn];
    return route.fulfill({ json: typeof reply === 'function' ? (reply as (b: Record<string, unknown>) => unknown)(body) : (reply ?? { ok: true }) });
  });
  return calls;
}

// Service d'authentification simulé : mot de passe « motdepasse1 » accepté, tout autre refusé.
async function mockAuth(page: Page): Promise<void> {
  await page.route(`${HOST}/auth/v1/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/token')) {
      const body = (request.postDataJSON() ?? {}) as { password?: string };
      if (body.password === 'motdepasse1') return route.fulfill({ json: session });
      return route.fulfill({ status: 400, json: { error: 'invalid_grant', error_code: 'invalid_credentials', msg: 'Invalid login credentials' } });
    }
    if (path.endsWith('/signup')) return route.fulfill({ json: { ...session, user: { ...user, identities: [{ id: 'x' }] } } });
    if (path.endsWith('/logout')) return route.fulfill({ status: 204 });
    return route.fulfill({ status: 404, json: {} });
  });
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Paramètres' }).click();
  const settings = page.getByRole('dialog', { name: 'Paramètres' });
  await expect(settings).toBeVisible();
  return settings;
}

// La page passe en arrière-plan : c'est là que les statistiques en attente partent.
const hidePage = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });

test.describe('compte en ligne', () => {
  test('connexion, session conservée après rechargement, puis déconnexion', async ({ page }) => {
    const problems = trackProblems(page);
    const calls = await mockRpc(page);
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await expect(settings.getByRole('heading', { name: 'Compte en ligne' })).toBeVisible();

    await settings.getByRole('textbox', { name: 'Adresse e-mail' }).fill('moi@example.org');
    await settings.getByLabel('Mot de passe (8 caractères minimum)').fill('motdepasse1');
    await settings.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await expect(settings.getByText('Connecté : moi@example.org')).toBeVisible();
    await expect.poll(() => calls.touch_profile?.length ?? 0).toBe(1);
    expect(calls.touch_profile[0].auth).toBe(`Bearer ${ACCESS}`);
    expect(calls.touch_profile[0].body).toMatchObject({ p_platform: 'web' });

    await page.reload();
    const again = await openSettings(page);
    await expect(again.getByText('Connecté : moi@example.org')).toBeVisible();

    await again.getByRole('button', { name: 'Se déconnecter', exact: true }).click();
    await expect(again.getByRole('button', { name: 'Se connecter', exact: true })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('un mot de passe refusé ou trop court est expliqué, sans envoi inutile', async ({ page }) => {
    await mockRpc(page);
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    const email = settings.getByRole('textbox', { name: 'Adresse e-mail' });
    const password = settings.getByLabel('Mot de passe (8 caractères minimum)');

    await email.fill('moi@example.org');
    await password.fill('court');
    await settings.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await expect(settings.getByRole('alert')).toContainText('au moins 8');

    await password.fill('mauvaismdp1');
    await settings.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await expect(settings.getByRole('alert')).toContainText('E-mail ou mot de passe incorrect.');

    await email.fill('pas-une-adresse');
    await settings.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await expect(settings.getByRole('alert')).toContainText('adresse e-mail valide');
  });

  test('créer un compte connecte aussitôt quand le service n\'exige pas de confirmation', async ({ page }) => {
    await mockRpc(page);
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await settings.getByRole('textbox', { name: 'Adresse e-mail' }).fill('nouveau@example.org');
    await settings.getByLabel('Mot de passe (8 caractères minimum)').fill('motdepasse1');
    await settings.getByRole('button', { name: 'Créer un compte' }).click();
    await expect(settings.getByText('Connecté : moi@example.org')).toBeVisible();
  });

  test('supprimer le compte efface les données côté service puis ferme la session', async ({ page }) => {
    const calls = await mockRpc(page);
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await settings.getByRole('textbox', { name: 'Adresse e-mail' }).fill('moi@example.org');
    await settings.getByLabel('Mot de passe (8 caractères minimum)').fill('motdepasse1');
    await settings.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await expect(settings.getByText('Connecté : moi@example.org')).toBeVisible();

    page.once('dialog', (dialog) => {
      expect(dialog.message()).toContain('Vos parcours sur cet appareil ne sont pas touchés');
      void dialog.accept();
    });
    await settings.getByRole('button', { name: 'Supprimer mon compte en ligne' }).click();
    await expect(page.getByText('Compte en ligne supprimé.')).toBeVisible();
    expect(calls.delete_my_account).toHaveLength(1);
    expect(calls.delete_my_account[0].auth).toBe(`Bearer ${ACCESS}`);
    await expect(settings.getByRole('button', { name: 'Se connecter', exact: true })).toBeVisible();
  });
});

test.describe('statistiques d\'usage', () => {
  test('rien ne part avant l\'accord ; ensuite seuls des noms d\'événements partent, sans position', async ({ page }) => {
    const calls = await mockRpc(page);
    await mockAuth(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Outils', exact: true }).click();
    await hidePage(page);
    await page.waitForTimeout(300);
    expect(calls.log_events).toBeUndefined();

    await page.getByRole('button', { name: 'Paramètres' }).click();
    const settings = page.getByRole('dialog', { name: 'Paramètres' });
    const consent = settings.getByRole('switch', { name: /^Statistiques d'usage anonymes/ });
    await expect(consent).toHaveAttribute('aria-checked', 'false');
    await consent.click();
    await expect(consent).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('button', { name: 'Outils', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Outils' })).toBeVisible();
    await hidePage(page);
    await expect.poll(() => calls.log_events?.length ?? 0).toBe(1);

    const body = calls.log_events[0].body as { p_device: string; p_platform: string; p_events: { name: string; props?: Record<string, unknown> }[] };
    expect(body.p_device).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.p_platform).toBe('web');
    expect(body.p_events).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'panel_open', props: { panel: 'tools' } })]));
    expect(JSON.stringify(body)).not.toMatch(/"(lng|lat|latitude|longitude)"/);
  });
});

test.describe('suggestions', () => {
  async function openFeedback(page: Page) {
    await page.goto('/');
    await page.getByRole('button', { name: 'Outils', exact: true }).click();
    await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Suggestions/ }).click();
    const panel = page.getByRole('dialog', { name: 'Proposer une amélioration' });
    await expect(panel).toBeVisible();
    return panel;
  }

  test('« Envoyer » confie le message à la base, avec l\'appareil et le contact', async ({ page }) => {
    const problems = trackProblems(page);
    const calls = await mockRpc(page);
    const panel = await openFeedback(page);
    await expect(panel).toContainText('groad-test.supabase.co');

    await panel.getByRole('radio', { name: 'Problème' }).click();
    await panel.getByRole('textbox', { name: /Votre message/ }).fill('Le profil ne s’affiche pas quand je roule hors ligne.');
    await panel.getByRole('textbox', { name: /E-mail ou téléphone/ }).fill('moi@example.ch');
    await panel.getByRole('button', { name: 'Envoyer', exact: true }).click();
    await expect(page.getByText('Merci ! Votre suggestion est envoyée.')).toBeVisible();

    expect(calls.submit_feedback).toHaveLength(1);
    expect(calls.submit_feedback[0].body).toMatchObject({ p_kind: 'problem', p_message: 'Le profil ne s’affiche pas quand je roule hors ligne.', p_contact: 'moi@example.ch' });
    expect(calls.submit_feedback[0].body.p_device).toMatch(/^[0-9a-f-]{36}$/);
    await expect(panel.getByRole('list', { name: 'Mes suggestions' })).toContainText('Envoyée');
    expect(problems).toEqual([]);
  });

  test('un refus pour trop de messages garde la suggestion pour un nouvel essai', async ({ page }) => {
    const calls = await mockRpc(page, { submit_feedback: { error: 'rate_limited' } });
    const panel = await openFeedback(page);
    await panel.getByRole('textbox', { name: /Votre message/ }).fill('Une idée envoyée trop souvent à la suite.');
    await panel.getByRole('button', { name: 'Envoyer', exact: true }).click();
    await expect(page.getByText(/Trop de messages/)).toBeVisible();
    const mine = panel.getByRole('list', { name: 'Mes suggestions' });
    await expect(mine).toContainText('Pas encore envoyée');
    expect(calls.submit_feedback).toHaveLength(1);
    await mine.getByRole('button', { name: 'Envoyer', exact: true }).click();
    await expect.poll(() => calls.submit_feedback.length).toBe(2);
  });
});

test.describe('suivi en direct sur la base en ligne', () => {
  test('on démarre, la position part avec la clé, on arrête, et le lien est lisible sans compte', async ({ page, browser }) => {
    const problems = trackProblems(page);
    await mockGps(page);
    const snapshot = { name: 'Tour du Jura', route: null, position: { lng: FIX.lng, lat: FIX.lat, accuracy: 8, speed: 12, heading: 90, at: Date.now() }, returnBy: null, ended: false, startedAt: Date.now() - 60_000, updatedAt: Date.now() - 3000, now: Date.now() };
    const calls = await mockRpc(page, { live_create: { id: LIVE_ID, key: LIVE_KEY }, live_read: snapshot });
    await page.goto('/');
    await page.getByRole('button', { name: 'Outils', exact: true }).click();
    await page.getByRole('dialog', { name: 'Outils' }).getByRole('button', { name: /^Suivi en direct/ }).click();
    const panel = page.getByRole('dialog', { name: 'Suivi en direct' });
    await panel.getByLabel(/Nom affiché/).fill('Tour du Jura');
    await panel.getByRole('button', { name: 'Démarrer le partage en direct' }).click();

    const link = panel.getByRole('textbox', { name: 'Lien de suivi' });
    await expect(link).toHaveValue(`http://127.0.0.1:4304/live.html#${LIVE_ID}`);
    expect(calls.live_create).toHaveLength(1);
    expect(calls.live_create[0].body).toEqual({ p_name: 'Tour du Jura', p_route: null });
    expect(await link.inputValue()).not.toContain(LIVE_KEY);

    await expect.poll(() => calls.live_update?.length ?? 0).toBeGreaterThan(0);
    expect(calls.live_update[0].body).toMatchObject({ p_id: LIVE_ID, p_key: LIVE_KEY, p_body: { position: { lat: FIX.lat, lng: FIX.lng, accuracy: 8 } } });
    await expect(panel).toContainText('Dernière position envoyée');

    // Un proche ouvre le lien sans compte ni application : la page lit le partage avec la clé publique seulement.
    const viewer = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    const viewerCalls = await mockRpc(viewer, { live_read: snapshot });
    await viewer.goto(`http://127.0.0.1:4304/live.html#${LIVE_ID}`);
    await expect(viewer.getByRole('heading', { name: 'Tour du Jura' })).toBeVisible();
    expect(viewerCalls.live_read[0].body).toEqual({ p_id: LIVE_ID });
    expect(viewerCalls.live_read[0].auth).toMatch(/^Bearer eyJ/);
    await viewer.context().close();

    await panel.getByRole('button', { name: 'Arrêter le partage' }).click();
    await expect.poll(() => calls.live_end?.length ?? 0).toBe(1);
    expect(calls.live_end[0].body).toEqual({ p_id: LIVE_ID, p_key: LIVE_KEY });
    expect(problems).toEqual([]);
  });

  test('un partage inconnu ou terminé est expliqué au lecteur', async ({ page }) => {
    await mockRpc(page, { live_read: { error: 'not_found' } });
    await page.goto(`/live.html#${LIVE_ID}`);
    await expect(page.getByRole('heading', { name: 'Ce partage n’existe plus' })).toBeVisible();
  });
});
