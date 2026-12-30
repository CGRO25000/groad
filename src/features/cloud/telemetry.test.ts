import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const JWT = `eyJhbGciOiJIUzI1NiJ9.${'a'.repeat(24)}.${'b'.repeat(12)}`;

async function load(configured = true) {
  vi.stubEnv('VITE_SUPABASE_URL', configured ? 'https://abc.supabase.co' : '');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', configured ? JWT : '');
  vi.resetModules();
  const settings = await import('@/features/settings/settingsStore');
  return { telemetry: await import('./telemetry'), settings: settings.useSettingsStore, rpc: await import('./rpc') };
}

const ok = (body: unknown = { ok: true }) => vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify(body), { status: 200 }));
const sentEvents = (fetchMock: ReturnType<typeof ok>, call = 0) => (JSON.parse((fetchMock.mock.calls[call][1] as RequestInit).body as string) as { p_events: { name: string; props?: unknown }[] }).p_events;

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('statistiques d\'usage', () => {
  it("ne garde rien tant que la personne n'a pas accepté", async () => {
    const { telemetry } = await load();
    telemetry.resetEvents();
    telemetry.track('app_open');
    expect(telemetry.pendingEvents()).toEqual([]);
  });

  it('ne garde rien sans service en ligne, même avec l\'accord', async () => {
    const { telemetry, settings } = await load(false);
    settings.setState({ usageStats: true });
    telemetry.track('app_open');
    expect(telemetry.statsEnabled()).toBe(false);
    expect(telemetry.pendingEvents()).toEqual([]);
  });

  it('met en file les événements au bon format et écarte les noms invalides', async () => {
    const { telemetry, settings } = await load();
    settings.setState({ usageStats: true });
    telemetry.resetEvents();
    telemetry.track('nav_start', { activity: 'moto' }, 1000);
    telemetry.track('Mauvais nom');
    telemetry.track('1abc');
    telemetry.track('x'.repeat(61));
    expect(telemetry.pendingEvents()).toEqual([{ name: 'nav_start', at: 1000, props: { activity: 'moto' } }]);
  });

  it('ne retient que des propriétés simples et courtes, sans texte libre', async () => {
    const { telemetry } = await load();
    expect(telemetry.cleanProps(undefined)).toBeUndefined();
    expect(telemetry.cleanProps({})).toBeUndefined();
    expect(
      telemetry.cleanProps({ activity: 'moto', km: 12.3456, ok: true, nom: 'Sortie du dimanche à Bienne', lieu: [7, 47], vide: null, Mauvais: 'x', long: 'x'.repeat(41), inf: Infinity }),
    ).toEqual({ activity: 'moto', km: 12.35, ok: true });
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(telemetry.cleanProps(many) ?? {})).toHaveLength(8);
  });

  it('envoie le lot à la base avec l\'appareil, la plateforme et la version', async () => {
    const { telemetry, settings } = await load();
    settings.setState({ usageStats: true });
    telemetry.resetEvents();
    const fetchMock = ok({ ok: true, stored: 2 });
    vi.stubGlobal('fetch', fetchMock);
    telemetry.track('app_open', undefined, 1);
    telemetry.track('panel_open', { panel: 'tools' }, 2);
    await telemetry.flushEvents();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://abc.supabase.co/rest/v1/rpc/log_events');
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string) as Record<string, unknown>;
    expect(body).toMatchObject({ p_platform: 'web', p_events: [{ name: 'app_open', at: 1 }, { name: 'panel_open', at: 2, props: { panel: 'tools' } }] });
    expect(body.p_device).toMatch(/^[0-9a-f-]{36}$/);
    expect(telemetry.pendingEvents()).toEqual([]);
  });

  it('renvoie les événements après une panne réseau, mais pas après un refus du service', async () => {
    const { telemetry, settings } = await load();
    settings.setState({ usageStats: true });
    telemetry.resetEvents();
    telemetry.track('app_open', undefined, 1);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await telemetry.flushEvents();
    expect(telemetry.pendingEvents()).toHaveLength(1);

    const retry = ok();
    vi.stubGlobal('fetch', retry);
    await telemetry.flushEvents();
    expect(sentEvents(retry)).toHaveLength(1);
    expect(telemetry.pendingEvents()).toEqual([]);

    telemetry.track('app_open', undefined, 2);
    vi.stubGlobal('fetch', ok({ error: 'rate_limited' }));
    await telemetry.flushEvents();
    expect(telemetry.pendingEvents()).toEqual([]);
  });

  it('envoie au plus 50 événements à la fois et borne la file', async () => {
    const { telemetry, settings } = await load();
    settings.setState({ usageStats: true });
    telemetry.resetEvents();
    const failing = vi.fn(async () => Promise.reject(new TypeError('Failed to fetch')));
    vi.stubGlobal('fetch', failing);
    // À 20 événements, un envoi part tout seul : on attend qu'il ait échoué avant de compter.
    for (let i = 0; i < 130; i++) telemetry.track('tick', { i }, i);
    await vi.waitFor(() => expect(failing).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(telemetry.pendingEvents().length).toBeLessThanOrEqual(100);
    const sent = ok();
    vi.stubGlobal('fetch', sent);
    await telemetry.flushEvents();
    expect(sentEvents(sent).length).toBeLessThanOrEqual(50);
  });

  it('vide la file et n\'envoie rien si l\'accord est retiré', async () => {
    const { telemetry, settings } = await load();
    settings.setState({ usageStats: true });
    telemetry.resetEvents();
    telemetry.track('app_open');
    settings.setState({ usageStats: false });
    const fetchMock = ok();
    vi.stubGlobal('fetch', fetchMock);
    await telemetry.flushEvents();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(telemetry.pendingEvents()).toEqual([]);
  });
});
