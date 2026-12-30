import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleFeedback, RATE_LIMIT, RATE_WINDOW_MS } from '../src/core/feedback.js';
import type { ApiRequest } from '../src/core/http.js';
import { handleSync, SYNC_TTL_MS } from '../src/core/sync.js';
import { MemoryStore } from '../src/core/store.js';

const NOW = 1_800_000_000_000;
const request = (over: Partial<ApiRequest>): ApiRequest => ({ method: 'POST', id: null, query: {}, headers: {}, body: undefined, bodyBytes: 0, ip: '1.2.3.4', ...over });

describe('suggestions', () => {
  const body = { kind: 'idea', message: 'Ajoutez un mode très sombre', contact: 'moi@example.org', createdAt: NOW, app: { app: '0.2.0', browser: 'UA', online: true, secret: 'x' } };

  it('garde une suggestion valide et ne retient que les champs connus', async () => {
    const store = new MemoryStore();
    assert.equal((await handleFeedback(store, request({ body }), NOW)).status, 204);
    assert.equal(store.size, 2);
  });

  it('refuse un type inconnu, un message trop court ou illisible', async () => {
    const store = new MemoryStore();
    assert.equal((await handleFeedback(store, request({ body: { ...body, kind: 'spam' } }), NOW)).status, 400);
    assert.equal((await handleFeedback(store, request({ body: { ...body, message: 'court' } }), NOW)).status, 400);
    assert.equal((await handleFeedback(store, request({ body: null }), NOW)).status, 400);
    assert.equal((await handleFeedback(store, request({ method: 'GET' }), NOW)).status, 405);
    assert.equal((await handleFeedback(store, request({ body, bodyBytes: 20_000 }), NOW)).status, 413);
  });

  it('accepte un rapport de plantage', async () => {
    assert.equal((await handleFeedback(new MemoryStore(), request({ body: { ...body, kind: 'crash' } }), NOW)).status, 204);
  });

  it('limite le débit par adresse puis le rétablit', async () => {
    const store = new MemoryStore();
    for (let i = 0; i < RATE_LIMIT; i++) assert.equal((await handleFeedback(store, request({ body }), NOW + i)).status, 204);
    assert.equal((await handleFeedback(store, request({ body }), NOW + 10)).status, 429);
    assert.equal((await handleFeedback(store, request({ body, ip: '5.6.7.8' }), NOW + 10)).status, 204);
    assert.equal((await handleFeedback(store, request({ body }), NOW + RATE_WINDOW_MS + 1)).status, 204);
  });
});

describe('synchronisation chiffrée', () => {
  const id = 'abcdefghijklmnopqrstuv';
  const key = 'k'.repeat(43);
  const other = 'o'.repeat(43);
  const headers = (k: string) => ({ authorization: `Bearer ${k}` });
  const blob = { iv: 'AAAAAAAAAAAAAAAA', data: Buffer.from('chiffré').toString('base64'), version: 1 };

  it('enregistre puis rend la sauvegarde avec la même clé', async () => {
    const store = new MemoryStore();
    assert.equal((await handleSync(store, request({ method: 'PUT', id, headers: headers(key), body: blob }), NOW)).status, 200);
    const get = await handleSync(store, request({ method: 'GET', id, headers: headers(key) }), NOW + 1000);
    assert.equal(get.status, 200);
    assert.deepEqual(get.body, { ...blob, updatedAt: NOW });
  });

  it('refuse une autre clé en lecture, en écriture et en suppression', async () => {
    const store = new MemoryStore();
    await handleSync(store, request({ method: 'PUT', id, headers: headers(key), body: blob }), NOW);
    for (const method of ['GET', 'PUT', 'DELETE']) {
      assert.equal((await handleSync(store, request({ method, id, headers: headers(other), body: blob }), NOW + 1)).status, 403, method);
    }
    assert.equal((await handleSync(store, request({ method: 'GET', id }), NOW + 1)).status, 401);
  });

  it('remplace la sauvegarde et la supprime', async () => {
    const store = new MemoryStore();
    await handleSync(store, request({ method: 'PUT', id, headers: headers(key), body: blob }), NOW);
    const next = { ...blob, data: Buffer.from('nouveau').toString('base64') };
    await handleSync(store, request({ method: 'PUT', id, headers: headers(key), body: next }), NOW + 5);
    assert.equal(((await handleSync(store, request({ method: 'GET', id, headers: headers(key) }), NOW + 6)).body as { data: string }).data, next.data);
    assert.equal((await handleSync(store, request({ method: 'DELETE', id, headers: headers(key) }), NOW + 7)).status, 204);
    assert.equal((await handleSync(store, request({ method: 'GET', id, headers: headers(key) }), NOW + 8)).status, 404);
  });

  it('refuse des données mal formées ou trop volumineuses', async () => {
    const store = new MemoryStore();
    const put = (body: unknown) => handleSync(store, request({ method: 'PUT', id, headers: headers(key), body }), NOW);
    assert.equal((await put({ iv: 'é', data: 'AAAA' })).status, 400);
    assert.equal((await put({ iv: 'AAAA', data: 'pas du base64 !' })).status, 400);
    assert.equal((await put({ iv: 'AAAA', data: 'A'.repeat(11 * 1024 * 1024) })).status, 413);
  });

  it('efface une sauvegarde au bout d\'un an sans renouvellement', async () => {
    const store = new MemoryStore();
    await handleSync(store, request({ method: 'PUT', id, headers: headers(key), body: blob }), NOW);
    assert.equal((await handleSync(store, request({ method: 'GET', id, headers: headers(key) }), NOW + SYNC_TTL_MS + 1)).status, 404);
  });

  it('refuse un identifiant mal formé', async () => {
    assert.equal((await handleSync(new MemoryStore(), request({ method: 'GET', id: 'court', headers: headers(key) }), NOW)).status, 404);
  });
});
