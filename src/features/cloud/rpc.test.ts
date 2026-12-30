import { afterEach, describe, expect, it, vi } from 'vitest';

const JWT = `eyJhbGciOiJIUzI1NiJ9.${'a'.repeat(24)}.${'b'.repeat(12)}`;

async function load(env: { url?: string; key?: string } = { url: 'https://abc.supabase.co/', key: JWT }) {
  vi.stubEnv('VITE_SUPABASE_URL', env.url ?? '');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', env.key ?? '');
  vi.resetModules();
  return { config: await import('./config'), rpc: await import('./rpc') };
}

const reply = (status: number, body: unknown) => vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('configuration du service en ligne', () => {
  it("n'accepte qu'une adresse HTTPS (ou locale) et une clé plausible", async () => {
    const { config } = await load();
    expect(config.parseCloudUrl('https://abc.supabase.co/')).toBe('https://abc.supabase.co');
    expect(config.parseCloudUrl(' https://abc.supabase.co ')).toBe('https://abc.supabase.co');
    expect(config.parseCloudUrl('http://127.0.0.1:54321')).toBe('http://127.0.0.1:54321');
    expect(config.parseCloudUrl('http://abc.supabase.co')).toBeNull();
    expect(config.parseCloudUrl('https://abc.supabase.co/path')).toBeNull();
    expect(config.parseCloudUrl('javascript:alert(1)')).toBeNull();
    expect(config.parseCloudUrl('')).toBeNull();
    expect(config.parseCloudUrl(undefined)).toBeNull();
    expect(config.parseCloudKey(JWT)).toBe(JWT);
    expect(config.parseCloudKey('sb_publishable_abcdefghijklmnop')).toBe('sb_publishable_abcdefghijklmnop');
    expect(config.parseCloudKey('court')).toBeNull();
    expect(config.parseCloudKey('a b c d e f g h i j k l m n o p')).toBeNull();
  });

  it('reste désactivée sans adresse ou sans clé', async () => {
    expect((await load()).config.cloudConfigured).toBe(true);
    expect((await load({ url: 'https://abc.supabase.co' })).config.cloudConfigured).toBe(false);
    expect((await load({ key: JWT })).config.cloudConfigured).toBe(false);
    expect((await load({})).config.CLOUD_URL).toBeNull();
  });

  it('les liens partagés pointent vers l\'adresse publique quand elle est donnée', async () => {
    const { config } = await load();
    expect(config.linkBase('https://localhost', '/', '')).toEqual({ origin: 'https://localhost', base: '/' });
    expect(config.linkBase('https://localhost', '/app/', 'https://groad.example')).toEqual({ origin: 'https://groad.example', base: '/' });
    expect(config.linkBase('https://localhost', '/', 'http://groad.example')).toEqual({ origin: 'https://localhost', base: '/' });
  });
});

describe('appel des fonctions de la base', () => {
  it('envoie la clé publique et le corps JSON, et rend la réponse', async () => {
    const { rpc } = await load();
    const fetchMock = reply(200, { ok: true });
    vi.stubGlobal('fetch', fetchMock);
    expect(await rpc.rpc('live_read', { p_id: 'x' })).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://abc.supabase.co/rest/v1/rpc/live_read');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"p_id":"x"}');
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect(init.headers).toMatchObject({ apikey: JWT, Authorization: `Bearer ${JWT}`, 'Content-Type': 'application/json' });
  });

  it("n'envoie pas de jeton quand la clé n'en est pas un, et utilise celui du compte quand il y en a un", async () => {
    const { rpc } = await load({ url: 'https://abc.supabase.co', key: 'sb_publishable_abcdefghijklmnop' });
    const fetchMock = reply(200, {});
    vi.stubGlobal('fetch', fetchMock);
    await rpc.rpc('f');
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).not.toHaveProperty('Authorization');
    rpc.setTokenSource(async () => 'jeton-du-compte');
    await rpc.rpc('f');
    expect((fetchMock.mock.calls[1][1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer jeton-du-compte', apikey: 'sb_publishable_abcdefghijklmnop' });
    rpc.setTokenSource(async () => {
      throw new Error('session illisible');
    });
    await rpc.rpc('f');
    expect((fetchMock.mock.calls[2][1] as RequestInit).headers).not.toHaveProperty('Authorization');
  });

  it.each([
    ['invalid', 400],
    ['unauthorized', 401],
    ['forbidden', 403],
    ['not_found', 404],
    ['too_big', 413],
    ['rate_limited', 429],
  ])('transforme le refus « %s » en erreur %i', async (code, status) => {
    const { rpc } = await load();
    vi.stubGlobal('fetch', reply(200, { error: code }));
    await expect(rpc.rpc('f')).rejects.toMatchObject({ name: 'CloudError', code, status });
  });

  it('rend les erreurs HTTP de la passerelle avec leur code', async () => {
    const { rpc } = await load();
    vi.stubGlobal('fetch', reply(404, { code: 'PGRST202', message: 'Could not find the function public.live_read' }));
    await expect(rpc.rpc('live_read')).rejects.toMatchObject({ code: 'PGRST202', status: 404, message: expect.stringContaining('live_read') });
    vi.stubGlobal('fetch', reply(500, null));
    await expect(rpc.rpc('f')).rejects.toMatchObject({ code: 'http', status: 500 });
  });

  it('signale un service injoignable, et laisse passer une annulation voulue', async () => {
    const { rpc } = await load();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(rpc.rpc('f')).rejects.toMatchObject({ code: 'network', status: 0 });
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('annulé', 'AbortError'))));
    await expect(rpc.rpc('f', {}, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it("refuse d'appeler un service qui n'est pas configuré", async () => {
    const { rpc } = await load({});
    const fetchMock = reply(200, {});
    vi.stubGlobal('fetch', fetchMock);
    await expect(rpc.rpc('f')).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
