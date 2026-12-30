import { afterEach, describe, expect, it, vi } from 'vitest';

const JWT = `eyJhbGciOiJIUzI1NiJ9.${'a'.repeat(24)}.${'b'.repeat(12)}`;
const ID = 'AbCdEfGhIjKlMnOpQrStUv';
const KEY = 'k'.repeat(43);

async function load() {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', JWT);
  vi.resetModules();
  return {
    live: await import('@/features/live/liveApi'),
    sync: await import('@/features/sync/syncApi'),
    send: await import('@/features/feedback/feedbackSend'),
    feedback: await import('@/features/feedback/feedback'),
  };
}

const answer = (body: unknown, status = 200) => vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
const called = (mock: ReturnType<typeof answer>, call = 0) => ({ fn: String(mock.mock.calls[call][0]).split('/rpc/')[1], body: JSON.parse((mock.mock.calls[call][1] as RequestInit).body as string) as Record<string, unknown> });

const snapshot = { name: 'Sortie', route: null, position: { lng: 7.2, lat: 47.1, accuracy: 5, speed: 3, heading: 90, at: 1000 }, returnBy: null, ended: false, startedAt: 500, updatedAt: 900, now: 1100 };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('suivi en direct sur la base en ligne', () => {
  it('crée un partage avec son nom, son tracé et l\'heure de retour seulement si elle est donnée', async () => {
    const { live } = await load();
    const fetchMock = answer({ id: ID, key: KEY });
    vi.stubGlobal('fetch', fetchMock);
    expect(await live.createSession({ name: 'Sortie', route: [[7, 47], [7.1, 47.1]] })).toEqual({ id: ID, key: KEY });
    expect(called(fetchMock)).toEqual({ fn: 'live_create', body: { p_name: 'Sortie', p_route: [[7, 47], [7.1, 47.1]] } });
    await live.createSession({ name: '', route: null, returnBy: 123 });
    expect(called(fetchMock, 1).body).toEqual({ p_name: '', p_route: null, p_return_by: 123 });
    vi.stubGlobal('fetch', answer({ id: 'court', key: KEY }));
    await expect(live.createSession({ name: '', route: null })).rejects.toMatchObject({ status: 502 });
  });

  it('envoie la position, le tracé et l\'heure de retour tels que la base les attend', async () => {
    const { live } = await load();
    const fetchMock = answer({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const position = { lng: 7.2, lat: 47.1, accuracy: 5, speed: null, heading: null, at: 1000 };
    await live.sendPosition(ID, KEY, position);
    expect(called(fetchMock)).toEqual({ fn: 'live_update', body: { p_id: ID, p_key: KEY, p_body: { position } } });
    await live.sendPosition(ID, KEY, position, { route: null, returnBy: 5 });
    expect(called(fetchMock, 1).body.p_body).toEqual({ position, route: null, returnBy: 5 });
    await live.endSession(ID, KEY);
    expect(called(fetchMock, 2)).toEqual({ fn: 'live_end', body: { p_id: ID, p_key: KEY } });
  });

  it('lit un partage et un groupe', async () => {
    const { live } = await load();
    const fetchMock = answer(snapshot);
    vi.stubGlobal('fetch', fetchMock);
    expect(await live.fetchSnapshot(ID)).toMatchObject({ name: 'Sortie', position: { lng: 7.2 }, ended: false, now: 1100 });
    expect(called(fetchMock)).toEqual({ fn: 'live_read', body: { p_id: ID } });

    const other = 'ZyXwVuTsRqPoNmLkJiHgFe';
    vi.stubGlobal('fetch', answer({ now: 1100, shares: { [ID]: snapshot, [other]: null } }));
    const group = await live.fetchGroup([ID, other]);
    expect(group[ID]).toMatchObject({ name: 'Sortie' });
    expect(group[other]).toBeNull();
  });

  it('traduit les refus de la base dans les mêmes erreurs que le service HTTP', async () => {
    const { live } = await load();
    vi.stubGlobal('fetch', answer({ error: 'not_found' }));
    await expect(live.fetchSnapshot(ID)).rejects.toMatchObject({ name: 'Error', status: 404, message: expect.stringContaining('existe plus') });
    vi.stubGlobal('fetch', answer({ error: 'forbidden' }));
    await expect(live.sendPosition(ID, KEY, { lng: 0, lat: 0, accuracy: 0, speed: null, heading: null, at: 1 })).rejects.toMatchObject({ status: 403 });
    vi.stubGlobal('fetch', answer({ error: 'rate_limited' }));
    await expect(live.endSession(ID, KEY)).rejects.toMatchObject({ status: 429 });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(live.fetchSnapshot(ID)).rejects.toMatchObject({ status: 0, message: expect.stringContaining('injoignable') });
    vi.stubGlobal('fetch', answer(null));
    await expect(live.fetchSnapshot(ID)).rejects.toMatchObject({ status: 502 });
  });
});

describe('synchronisation sur la base en ligne', () => {
  it('envoie, relit et efface la sauvegarde chiffrée', async () => {
    const { sync } = await load();
    const fetchMock = answer({ updatedAt: 1234 });
    vi.stubGlobal('fetch', fetchMock);
    expect(await sync.putBackup(ID, 'cle', { iv: 'AAAA', data: 'QUJD' })).toBe(1234);
    expect(called(fetchMock)).toEqual({ fn: 'sync_put', body: { p_id: ID, p_auth: 'cle', p_iv: 'AAAA', p_data: 'QUJD', p_version: 1 } });

    vi.stubGlobal('fetch', answer({ iv: 'AAAA', data: 'QUJD', version: 1, updatedAt: 99 }));
    expect(await sync.getBackup(ID, 'cle')).toEqual({ iv: 'AAAA', data: 'QUJD', updatedAt: 99 });

    const del = answer({ ok: true });
    vi.stubGlobal('fetch', del);
    await sync.deleteBackup(ID, 'cle');
    expect(called(del)).toEqual({ fn: 'sync_delete', body: { p_id: ID, p_auth: 'cle' } });
  });

  it('traduit les refus de la base', async () => {
    const { sync } = await load();
    vi.stubGlobal('fetch', answer({ error: 'not_found' }));
    await expect(sync.getBackup(ID, 'cle')).rejects.toMatchObject({ status: 404, message: expect.stringContaining('Aucune sauvegarde') });
    vi.stubGlobal('fetch', answer({ error: 'forbidden' }));
    await expect(sync.getBackup(ID, 'mauvaise')).rejects.toMatchObject({ status: 403, message: expect.stringContaining('refusé') });
    vi.stubGlobal('fetch', answer({ error: 'too_big' }));
    await expect(sync.putBackup(ID, 'cle', { iv: 'AAAA', data: 'QUJD' })).rejects.toMatchObject({ status: 413 });
    vi.stubGlobal('fetch', answer({ iv: 1 }));
    await expect(sync.getBackup(ID, 'cle')).rejects.toMatchObject({ status: 502 });
  });
});

describe('suggestions sur la base en ligne', () => {
  const item = { id: 's1', kind: 'idea' as const, message: 'Un mode nuit plus sombre', contact: 'moi@example.org', withTech: false, createdAt: 1_760_000_000_000, sentAt: null };

  it('passe par le canal « post » et envoie le message, le contact et l\'appareil', async () => {
    const { send, feedback } = await load();
    expect(feedback.channelFor('', '', true)).toBe('post');
    expect(feedback.channelFor('', '', false)).toBe('local');
    expect(feedback.feedbackHost()).toBe('abc.supabase.co');
    const fetchMock = answer({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    await send.sendSuggestion(item, null);
    const { fn, body } = called(fetchMock);
    expect(fn).toBe('submit_feedback');
    expect(body).toMatchObject({ p_kind: 'idea', p_message: 'Un mode nuit plus sombre', p_contact: 'moi@example.org', p_created_at: 1_760_000_000_000, p_app: null });
    expect(body.p_device).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('distingue ce qui se réessaie de ce qui est refusé', async () => {
    const { send } = await load();
    vi.stubGlobal('fetch', answer({ error: 'rate_limited' }));
    await expect(send.sendSuggestion(item, null)).rejects.toMatchObject({ retryable: true, message: expect.stringContaining('Trop de messages') });
    vi.stubGlobal('fetch', answer({ error: 'invalid' }));
    await expect(send.sendSuggestion(item, null)).rejects.toMatchObject({ retryable: false });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(send.sendSuggestion(item, null)).rejects.toMatchObject({ retryable: true, message: expect.stringContaining('injoignable') });
    vi.stubGlobal('fetch', answer({ code: 'PGRST202', message: 'x' }, 404));
    await expect(send.sendSuggestion(item, null)).rejects.toMatchObject({ retryable: true });
  });
});
