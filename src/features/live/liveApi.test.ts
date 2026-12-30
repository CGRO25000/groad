import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ native: false }));
vi.mock('@/lib/platform', () => ({ isNative: () => platform.native, platformName: () => (platform.native ? 'android' : 'web') }));

const { createSession, fetchSnapshot, LiveApiError } = await import('./liveApi');

const fetchMock = vi.fn();

beforeEach(() => {
  platform.native = false;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const ID = 'A'.repeat(22);
const KEY = 'B'.repeat(22);

describe('service de suivi sans base en ligne', () => {
  it('dans l\'application Android, dit que le service n\'est pas configuré sans rien envoyer', async () => {
    platform.native = true;
    const error = await createSession({ name: 'Sortie', route: null }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LiveApiError);
    expect((error as Error).message).toContain("service en ligne n'est pas configuré");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reconnaît un site statique qui répond par sa page d\'accueil', async () => {
    fetchMock.mockResolvedValue(new Response('<!doctype html><html></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }));
    await expect(createSession({ name: 'Sortie', route: null })).rejects.toMatchObject({ status: 404, message: expect.stringContaining("n'est pas configuré") });
    await expect(fetchSnapshot(ID)).rejects.toMatchObject({ status: 404 });
  });

  it('crée un partage quand le service du site répond', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: ID, key: KEY }), { status: 201, headers: { 'Content-Type': 'application/json' } }));
    await expect(createSession({ name: 'Sortie', route: null })).resolves.toEqual({ id: ID, key: KEY });
    expect(fetchMock).toHaveBeenCalledWith('/api/live', expect.objectContaining({ method: 'POST' }));
  });
});
