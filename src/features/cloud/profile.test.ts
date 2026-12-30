import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.hoisted(() => vi.fn());
const download = vi.hoisted(() => vi.fn());

vi.mock('./rpc', async () => ({ ...(await vi.importActual<typeof import('./rpc')>('./rpc')), rpc: rpcMock }));
vi.mock('@/features/exchange/exchangeActions', () => ({ downloadFile: download }));

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, String(value)),
  };
}

const LEGAL = '2026-12-30';

const profileReply = (patch: Record<string, unknown> = {}) => ({
  email: 'moi@example.org',
  displayName: 'Moi',
  createdAt: 1,
  details: { birthYear: null, gender: null, country: null, activities: [], ridingFrequency: null, purposes: [] },
  consents: { terms: null, privacy: null, age: null, analytics: false, demographics: false, marketing: false },
  entitlements: { plan: 'free', name: 'Gratuit', status: 'active', source: 'default', validUntil: null, cancelAtPeriodEnd: false, features: ['*'] },
  ...patch,
});

const names = () => rpcMock.mock.calls.map((c) => c[0] as string);

async function load() {
  vi.resetModules();
  const profile = await import('./profile');
  const { CloudError } = await import('./rpc');
  const { useSettingsStore } = await import('@/features/settings/settingsStore');
  const { useEntitlementStore } = await import('@/features/billing/entitlements');
  return { ...profile, CloudError, useSettingsStore, useEntitlementStore };
}

describe('profil en ligne du compte', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    download.mockReset();
    vi.stubGlobal('localStorage', memoryStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('charge le profil et l\'offre à la connexion', async () => {
    rpcMock.mockResolvedValue(profileReply({ entitlements: { plan: 'pro', name: 'Pro', status: 'active', source: 'grant', validUntil: null, cancelAtPeriodEnd: false, features: ['*'] } }));
    const { syncAfterSignIn, useOnlineProfileStore, useEntitlementStore } = await load();
    await syncAfterSignIn('moi@example.org');
    expect(names()).toEqual(['get_my_profile']);
    expect(useOnlineProfileStore.getState()).toMatchObject({ status: 'ready', error: null });
    expect(useOnlineProfileStore.getState().profile?.displayName).toBe('Moi');
    expect(useEntitlementStore.getState().current.plan).toBe('pro');
  });

  it('enregistre à la première connexion les accords donnés à l\'inscription, pour la bonne adresse seulement', async () => {
    rpcMock.mockResolvedValue(profileReply());
    const { queuePendingConsents, syncAfterSignIn } = await load();
    queuePendingConsents('Moi@Example.org');
    await syncAfterSignIn('autre@example.org');
    expect(names()).toEqual(['get_my_profile']);

    rpcMock.mockClear();
    await syncAfterSignIn('moi@example.org');
    expect(rpcMock.mock.calls.map((c) => [c[0], (c[1] as { p_kind?: string })?.p_kind])).toEqual([
      ['record_consent', 'terms'],
      ['record_consent', 'privacy'],
      ['record_consent', 'age'],
      ['get_my_profile', undefined],
    ]);
    expect(rpcMock.mock.calls[0][1]).toEqual({ p_kind: 'terms', p_version: LEGAL, p_granted: true });

    // Une fois enregistrés, ils ne le sont plus.
    rpcMock.mockClear();
    await syncAfterSignIn('moi@example.org');
    expect(names()).toEqual(['get_my_profile']);
  });

  it('garde l\'accord en attente quand l\'enregistrement échoue', async () => {
    const { queuePendingConsents, syncAfterSignIn, useOnlineProfileStore, CloudError } = await load();
    queuePendingConsents('moi@example.org');
    rpcMock.mockRejectedValueOnce(new CloudError('Le service en ligne est injoignable.', 'network', 0));
    await syncAfterSignIn('moi@example.org');
    expect(useOnlineProfileStore.getState().status).toBe('unavailable');
    expect(useOnlineProfileStore.getState().error).toContain('injoignable');

    rpcMock.mockReset();
    rpcMock.mockResolvedValue(profileReply());
    await syncAfterSignIn('moi@example.org');
    expect(names().filter((n) => n === 'record_consent')).toHaveLength(3);
  });

  it('continue sans profil détaillé quand la base n\'a pas reçu la migration', async () => {
    const { syncAfterSignIn, useOnlineProfileStore, CloudError } = await load();
    rpcMock.mockRejectedValue(new CloudError('Could not find the function public.get_my_profile', 'PGRST202', 404));
    await syncAfterSignIn('moi@example.org');
    expect(useOnlineProfileStore.getState()).toMatchObject({ status: 'unavailable', profile: null, error: null });

    rpcMock.mockReset();
    rpcMock.mockResolvedValue({ ok: true });
    await syncAfterSignIn('moi@example.org');
    expect(useOnlineProfileStore.getState()).toMatchObject({ status: 'unavailable', profile: null });
  });

  it('aligne le registre sur le réglage local des statistiques, une seule fois', async () => {
    rpcMock.mockImplementation(async (fn: string) => (fn === 'get_my_profile' ? profileReply() : { ok: true }));
    const { syncAfterSignIn, useSettingsStore } = await load();
    useSettingsStore.getState().setUsageStats(true);
    await syncAfterSignIn('moi@example.org');
    expect(rpcMock).toHaveBeenCalledWith('record_consent', { p_kind: 'analytics', p_version: LEGAL, p_granted: true });
    expect(names()).toEqual(['get_my_profile', 'record_consent', 'get_my_profile']);

    rpcMock.mockClear();
    await syncAfterSignIn('moi@example.org');
    expect(names()).toEqual(['get_my_profile']);
  });

  it('donne ou retire un accord, accepte les conditions et enregistre le profil, puis relit le profil', async () => {
    rpcMock.mockImplementation(async (fn: string) => (fn === 'get_my_profile' ? profileReply() : { ok: true }));
    const { setConsent, acceptLegal, saveDetails } = await load();
    expect(await setConsent('demographics', true)).toBe(true);
    expect(rpcMock.mock.calls[0]).toEqual(['record_consent', { p_kind: 'demographics', p_version: LEGAL, p_granted: true }]);
    expect(names()).toEqual(['record_consent', 'get_my_profile']);

    rpcMock.mockClear();
    expect(await acceptLegal()).toBe(true);
    expect(names()).toEqual(['record_consent', 'record_consent', 'record_consent', 'get_my_profile']);

    rpcMock.mockClear();
    expect(await saveDetails({ birthYear: 1985, gender: 'female', country: 'CH', activities: ['moto'], ridingFrequency: 'weekly', purposes: [] })).toBe(true);
    expect(rpcMock.mock.calls[0]).toEqual(['update_my_profile', { p_patch: { birth_year: 1985, gender: 'female', country: 'CH', activities: ['moto'], riding_frequency: 'weekly', purposes: null } }]);
  });

  it('explique un refus du service sans perdre l\'état', async () => {
    const { saveDetails, useOnlineProfileStore, CloudError } = await load();
    rpcMock.mockRejectedValue(new CloudError('consent_required', 'consent_required', 403));
    expect(await saveDetails({ birthYear: 1985, gender: null, country: null, activities: [], ridingFrequency: null, purposes: [] })).toBe(false);
    expect(useOnlineProfileStore.getState().error).toContain('profil détaillé');
    expect(useOnlineProfileStore.getState().busy).toBe(false);
  });

  it('exporte les données en fichier JSON', async () => {
    rpcMock.mockResolvedValue({ exportedAt: 1, account: { email: 'moi@example.org' } });
    const { exportMyData } = await load();
    expect(await exportMyData()).toBe(true);
    expect(download).toHaveBeenCalledTimes(1);
    const file = download.mock.calls[0][0] as { name: string; mime: string; content: string };
    expect(file).toMatchObject({ name: 'groad-donnees-en-ligne.json', mime: 'application/json' });
    expect(JSON.parse(file.content)).toMatchObject({ account: { email: 'moi@example.org' } });
  });

  it('revient à l\'offre gratuite et vide le profil à la déconnexion', async () => {
    rpcMock.mockResolvedValue(profileReply({ entitlements: { plan: 'pro', name: 'Pro', status: 'active', source: 'subscription', validUntil: null, cancelAtPeriodEnd: false, features: ['liveShare'] } }));
    const { syncAfterSignIn, resetOnlineProfile, useOnlineProfileStore, useEntitlementStore } = await load();
    await syncAfterSignIn('moi@example.org');
    expect(useEntitlementStore.getState().current.plan).toBe('pro');
    resetOnlineProfile();
    expect(useOnlineProfileStore.getState()).toMatchObject({ status: 'idle', profile: null });
    expect(useEntitlementStore.getState().current.plan).toBe('free');
  });
});
