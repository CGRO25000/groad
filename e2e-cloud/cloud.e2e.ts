import AxeBuilder from '@axe-core/playwright';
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
    if (path.endsWith('/recover')) return route.fulfill({ json: {} });
    if (path.endsWith('/user')) return route.fulfill({ json: user });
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
    await settings.getByRole('checkbox', { name: /J'ai 16 ans ou plus/ }).check();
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

// Profil en ligne tel que le renvoie get_my_profile ; les fonctions simulées en gardent l'état comme le ferait la base.
const LEGAL = '2026-12-30';
const emptyDetails = { birthYear: null, gender: null, country: null, activities: [], ridingFrequency: null, purposes: [] };

function accountReplies(initial: Record<string, unknown> = {}) {
  const state: Record<string, any> = {
    email: 'moi@example.org',
    displayName: 'Moi',
    createdAt: 1_760_000_000_000,
    details: emptyDetails,
    consents: { terms: { version: LEGAL, at: 1 }, privacy: { version: LEGAL, at: 1 }, age: { at: 1 }, analytics: false, demographics: false, marketing: false },
    entitlements: { plan: 'free', name: 'Gratuit', status: 'active', source: 'default', validUntil: null, cancelAtPeriodEnd: false, features: ['*'] },
    ...initial,
  };
  return {
    get_my_profile: () => state,
    record_consent: (body: Record<string, unknown>) => {
      const kind = String(body.p_kind);
      const granted = body.p_granted === true;
      if (['analytics', 'demographics', 'marketing'].includes(kind)) state.consents = { ...state.consents, [kind]: granted };
      else state.consents = { ...state.consents, [kind]: { version: body.p_version, at: 2 } };
      if (kind === 'demographics' && !granted) state.details = emptyDetails;
      return { ok: true };
    },
    update_my_profile: (body: Record<string, unknown>) => {
      const p = body.p_patch as Record<string, unknown>;
      state.details = { birthYear: p.birth_year, gender: p.gender, country: p.country, activities: p.activities ?? [], ridingFrequency: p.riding_frequency, purposes: p.purposes ?? [] };
      return { ok: true };
    },
    export_my_data: () => ({ exportedAt: 1, account: { email: 'moi@example.org' } }),
  };
}

async function signInAs(settings: ReturnType<Page['getByRole']>) {
  await settings.getByRole('textbox', { name: 'Adresse e-mail' }).fill('moi@example.org');
  await settings.getByLabel('Mot de passe (8 caractères minimum)').fill('motdepasse1');
  await settings.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(settings.getByText('Connecté : moi@example.org')).toBeVisible();
}

test.describe('profil en ligne', () => {
  test('affiche l\'offre et n\'enregistre le profil détaillé qu\'après accord, qui se retire à tout moment', async ({ page }) => {
    const problems = trackProblems(page);
    const calls = await mockRpc(page, accountReplies());
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await signInAs(settings);

    await expect(settings.getByText('Offre : Gratuit')).toBeVisible();
    await expect(settings.getByText('Toutes les fonctions sont incluses pour le moment.')).toBeVisible();
    await expect(settings.getByLabel('Année de naissance')).toHaveCount(0);

    await settings.getByRole('switch', { name: /Renseigner mon profil détaillé/ }).click();
    await expect(settings.getByLabel('Année de naissance')).toBeVisible();
    expect(calls.record_consent.at(-1)?.body).toEqual({ p_kind: 'demographics', p_version: LEGAL, p_granted: true });

    await settings.getByLabel('Année de naissance').fill('2015');
    await settings.getByRole('button', { name: 'Enregistrer le profil' }).click();
    await expect(settings.getByRole('alert').filter({ hasText: '16 ans' })).toBeVisible();
    expect(calls.update_my_profile).toBeUndefined();

    await settings.getByLabel('Année de naissance').fill('1985');
    await settings.getByLabel('Genre').selectOption('female');
    await settings.getByLabel('Pays', { exact: true }).selectOption('CH');
    await settings.getByRole('checkbox', { name: 'Moto' }).check();
    await settings.getByRole('checkbox', { name: 'Voiture' }).check();
    await settings.getByLabel('Fréquence de sortie').selectOption('weekly');
    await settings.getByRole('checkbox', { name: 'Sport' }).check();
    await settings.getByRole('button', { name: 'Enregistrer le profil' }).click();
    await expect(page.getByText('Profil enregistré.')).toBeVisible();
    expect(calls.update_my_profile).toHaveLength(1);
    expect(calls.update_my_profile[0].auth).toBe(`Bearer ${ACCESS}`);
    expect(calls.update_my_profile[0].body).toEqual({
      p_patch: { birth_year: 1985, gender: 'female', country: 'CH', activities: ['moto', '4x4'], riding_frequency: 'weekly', purposes: ['sport'] },
    });
    await expect(settings.getByLabel('Année de naissance')).toHaveValue('1985');

    await settings.getByRole('switch', { name: /Renseigner mon profil détaillé/ }).click();
    await expect(settings.getByLabel('Année de naissance')).toHaveCount(0);
    expect(calls.record_consent.at(-1)?.body).toEqual({ p_kind: 'demographics', p_version: LEGAL, p_granted: false });
    expect(problems).toEqual([]);
  });

  test('invite à accepter les conditions quand le compte ne les a pas encore acceptées', async ({ page }) => {
    const calls = await mockRpc(page, accountReplies({ consents: { terms: null, privacy: null, age: null, analytics: false, demographics: false, marketing: false } }));
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await signInAs(settings);

    const banner = settings.getByRole('region', { name: 'Conditions à accepter' });
    await expect(banner).toBeVisible();
    await expect(banner.getByRole('link', { name: "Lire les conditions d'utilisation" })).toHaveAttribute('href', /\/terms\.html$/);
    await expect(banner.getByRole('link', { name: 'Lire la politique de confidentialité' })).toHaveAttribute('href', /\/privacy\.html$/);
    await banner.getByRole('button', { name: /J'ai 16 ans ou plus et j'accepte/ }).click();
    await expect(banner).toHaveCount(0);
    expect(calls.record_consent.map((c) => (c.body as { p_kind: string }).p_kind)).toEqual(['terms', 'privacy', 'age']);
  });

  test('créer un compte exige l\'accord, puis l\'enregistre à la première connexion', async ({ page }) => {
    const calls = await mockRpc(page, accountReplies({ consents: { terms: null, privacy: null, age: null, analytics: false, demographics: false, marketing: false } }));
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await settings.getByRole('textbox', { name: 'Adresse e-mail' }).fill('moi@example.org');
    await settings.getByLabel('Mot de passe (8 caractères minimum)').fill('motdepasse1');
    await settings.getByRole('button', { name: 'Créer un compte' }).click();
    await expect(settings.getByRole('alert')).toContainText('Acceptez les conditions');
    await expect(settings.getByRole('button', { name: 'Se connecter', exact: true })).toBeVisible();

    await settings.getByRole('checkbox', { name: /J'ai 16 ans ou plus/ }).check();
    await settings.getByRole('button', { name: 'Créer un compte' }).click();
    await expect(settings.getByText('Connecté : moi@example.org')).toBeVisible();
    await expect.poll(() => calls.record_consent?.length ?? 0).toBe(3);
    expect(calls.record_consent.map((c) => (c.body as { p_kind: string; p_version: string }).p_kind)).toEqual(['terms', 'privacy', 'age']);
    expect(calls.record_consent.every((c) => (c.body as { p_version: string }).p_version === LEGAL)).toBe(true);
    await expect(settings.getByRole('region', { name: 'Conditions à accepter' })).toHaveCount(0);
  });

  test('les statistiques d\'usage suivent le registre des accords, dans les deux sens', async ({ page }) => {
    const calls = await mockRpc(page, accountReplies({ consents: { terms: { version: LEGAL, at: 1 }, privacy: { version: LEGAL, at: 1 }, age: { at: 1 }, analytics: true, demographics: false, marketing: false } }));
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await signInAs(settings);
    // Réglage local éteint, accord enregistré allumé : le registre est remis d'accord avec le réglage.
    await expect.poll(() => calls.record_consent?.length ?? 0).toBe(1);
    expect(calls.record_consent[0].body).toEqual({ p_kind: 'analytics', p_version: LEGAL, p_granted: false });

    const stats = settings.getByRole('switch', { name: /^Statistiques d'usage anonymes/ });
    await stats.click();
    await expect(stats).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => calls.record_consent.length).toBe(2);
    expect(calls.record_consent[1].body).toEqual({ p_kind: 'analytics', p_version: LEGAL, p_granted: true });
  });

  test('exporte les données du compte en fichier JSON', async ({ page }) => {
    await mockRpc(page, accountReplies());
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await signInAs(settings);
    const download = page.waitForEvent('download');
    await settings.getByRole('button', { name: 'Exporter mes données' }).click();
    expect((await download).suggestedFilename()).toBe('groad-donnees-en-ligne.json');
    await expect(page.getByText('Données exportées.')).toBeVisible();
  });

  test('sans la migration des comptes, la connexion fonctionne et le profil détaillé n\'apparaît pas', async ({ page }) => {
    const problems = trackProblems(page);
    await mockRpc(page);
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await signInAs(settings);
    await expect(settings.getByText(/^Offre :/)).toHaveCount(0);
    await expect(settings.getByRole('switch', { name: /Renseigner mon profil détaillé/ })).toHaveCount(0);
    await expect(settings.getByRole('button', { name: 'Se déconnecter', exact: true })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('est accessible, formulaire déplié', async ({ page }) => {
    await mockRpc(page, accountReplies({ consents: { terms: { version: LEGAL, at: 1 }, privacy: { version: LEGAL, at: 1 }, age: { at: 1 }, analytics: false, demographics: true, marketing: false } }));
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await signInAs(settings);
    await expect(settings.getByLabel('Année de naissance')).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'));
    const result = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map((v) => `${v.id} (${v.impact}) : ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });
});

test.describe('mot de passe oublié et liens reçus par e-mail', () => {
  test('« Mot de passe oublié » envoie le lien vers la page du compte, sans révéler si l\'adresse est inscrite', async ({ page }) => {
    await mockRpc(page);
    await mockAuth(page);
    await page.goto('/');
    const settings = await openSettings(page);
    await settings.getByRole('textbox', { name: 'Adresse e-mail' }).fill('pas-une-adresse');
    await settings.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
    await expect(settings.getByRole('alert')).toContainText('adresse e-mail valide');

    await settings.getByRole('textbox', { name: 'Adresse e-mail' }).fill('inconnu@example.org');
    const request = page.waitForRequest((r) => r.url().includes('/auth/v1/recover'));
    await settings.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
    const sent = await request;
    expect(new URL(sent.url()).searchParams.get('redirect_to')).toMatch(/\/account\.html$/);
    expect(sent.postDataJSON()).toMatchObject({ email: 'inconnu@example.org' });
    await expect(settings.getByText('Si un compte existe pour cette adresse')).toBeVisible();
  });

  test('le lien de réinitialisation ouvre la page du nouveau mot de passe, qui le change puis invite à se connecter', async ({ page }) => {
    const problems = trackProblems(page);
    await mockAuth(page);
    await page.goto(`/account.html#access_token=${ACCESS}&refresh_token=refresh-e2e&expires_in=3600&token_type=bearer&type=recovery`);
    await expect(page.getByRole('heading', { name: 'Nouveau mot de passe' })).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'));
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map((v) => v.id)).toEqual([]);

    await page.getByLabel(/^Nouveau mot de passe/).fill('court');
    await page.getByLabel('Confirmer le mot de passe').fill('court');
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
    await expect(page.getByRole('alert')).toContainText('au moins 8');
    await page.getByLabel(/^Nouveau mot de passe/).fill('nouveau-mdp-1');
    await page.getByLabel('Confirmer le mot de passe').fill('autre-mdp-1');
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
    await expect(page.getByRole('alert')).toContainText('pas identiques');

    await page.getByLabel('Confirmer le mot de passe').fill('nouveau-mdp-1');
    const update = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/auth/v1/user'));
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
    expect((await update).postDataJSON()).toMatchObject({ password: 'nouveau-mdp-1' });
    await expect(page.getByRole('heading', { name: 'Mot de passe modifié' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ouvrir Groad' })).toHaveAttribute('href', '/');
    expect(problems).toEqual([]);
  });

  test('un lien de confirmation d\'adresse, expiré ou incomplet est expliqué', async ({ page }) => {
    await mockAuth(page);
    await page.goto(`/account.html#access_token=${ACCESS}&refresh_token=refresh-e2e&expires_in=3600&token_type=bearer&type=signup`);
    await expect(page.getByRole('heading', { name: 'Adresse confirmée' })).toBeVisible();

    // Un simple changement de fragment ne recharge pas la page : on repart d'une page vierge.
    await page.goto('about:blank');
    await page.goto('/account.html#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    await expect(page.getByRole('heading', { name: 'Lien expiré' })).toBeVisible();
    await expect(page.getByText(/Mot de passe oublié/)).toBeVisible();

    await page.goto('about:blank');
    await page.goto('/account.html');
    await expect(page.getByRole('heading', { name: 'Lien invalide' })).toBeVisible();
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
