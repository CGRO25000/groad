import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ApiRequest } from '../src/core/http.js';
import { ENDED_TTL_MS, IDLE_TTL_MS, handleLive, MIN_WRITE_GAP_MS } from '../src/core/live.js';
import { MemoryStore } from '../src/core/store.js';

const NOW = 1_800_000_000_000;

const request = (over: Partial<ApiRequest>): ApiRequest => ({ method: 'GET', id: null, query: {}, headers: {}, body: undefined, bodyBytes: 0, ip: '1.2.3.4', ...over });
const auth = (key: string) => ({ authorization: `Bearer ${key}` });
const position = (over: Record<string, unknown> = {}) => ({ lng: 7.12345, lat: 47.12345, accuracy: 5, speed: 3, heading: 90, at: NOW, ...over });

async function create(store: MemoryStore, body: unknown = { name: 'Tour', route: null }) {
  const response = await handleLive(store, request({ method: 'POST', body }), NOW);
  assert.equal(response.status, 201);
  return response.body as { id: string; key: string };
}

describe('suivi en direct', () => {
  it('crée un partage avec un identifiant de 22 caractères et une clé secrète', async () => {
    const store = new MemoryStore();
    const { id, key } = await create(store);
    assert.match(id, /^[A-Za-z0-9_-]{22}$/);
    assert.ok(key.length >= 24);
  });

  it('refuse un nom ou un tracé invalides', async () => {
    const store = new MemoryStore();
    assert.equal((await handleLive(store, request({ method: 'POST', body: { name: 5 } }), NOW)).status, 400);
    assert.equal((await handleLive(store, request({ method: 'POST', body: { route: [[1, 2]] } }), NOW)).status, 400);
    assert.equal((await handleLive(store, request({ method: 'POST', body: { route: [[1, 2], [200, 2]] } }), NOW)).status, 400);
    assert.equal((await handleLive(store, request({ method: 'POST', body: {}, bodyBytes: 70_000 }), NOW)).status, 413);
  });

  it('met à jour la position avec la bonne clé et la rend à la lecture publique', async () => {
    const store = new MemoryStore();
    const { id, key } = await create(store);
    const put = await handleLive(store, request({ method: 'PUT', id, headers: auth(key), body: { position: position(), returnBy: NOW + 3_600_000 } }), NOW + 1000);
    assert.equal(put.status, 204);
    const get = await handleLive(store, request({ id }), NOW + 5000);
    assert.equal(get.status, 200);
    const snapshot = get.body as { position: { lat: number }; returnBy: number; ended: boolean; now: number; name: string };
    assert.equal(snapshot.position.lat, 47.12345);
    assert.equal(snapshot.returnBy, NOW + 3_600_000);
    assert.equal(snapshot.ended, false);
    assert.equal(snapshot.now, NOW + 5000);
    assert.equal(snapshot.name, 'Tour');
  });

  it('refuse sans clé (401) et avec une mauvaise clé (403), sans rien modifier', async () => {
    const store = new MemoryStore();
    const { id, key } = await create(store);
    assert.equal((await handleLive(store, request({ method: 'PUT', id, body: { position: position() } }), NOW)).status, 401);
    const wrong = await handleLive(store, request({ method: 'PUT', id, headers: auth(`${key.slice(0, -1)}${key.endsWith('A') ? 'B' : 'A'}`), body: { position: position() } }), NOW);
    assert.equal(wrong.status, 403);
    const get = await handleLive(store, request({ id }), NOW);
    assert.equal((get.body as { position: unknown }).position, null);
  });

  it('limite à une mise à jour toutes les 2 secondes', async () => {
    const store = new MemoryStore();
    const { id, key } = await create(store);
    const send = (t: number) => handleLive(store, request({ method: 'PUT', id, headers: auth(key), body: { position: position({ at: t }) } }), t);
    assert.equal((await send(NOW)).status, 204);
    assert.equal((await send(NOW + MIN_WRITE_GAP_MS - 1)).status, 429);
    assert.equal((await send(NOW + MIN_WRITE_GAP_MS)).status, 204);
  });

  it('valide chaque champ de la position', async () => {
    const store = new MemoryStore();
    const { id, key } = await create(store);
    for (const bad of [{ lat: 91 }, { lng: 'x' }, { speed: -1 }, { speed: 500 }, { heading: 400 }, { accuracy: -3 }, { at: NOW - 2 * 86_400_000 }]) {
      const response = await handleLive(store, request({ method: 'PUT', id, headers: auth(key), body: { position: position(bad) } }), NOW + 10_000);
      assert.equal(response.status, 400, JSON.stringify(bad));
    }
    assert.equal((await handleLive(store, request({ method: 'PUT', id, headers: auth(key), body: { position: position(), returnBy: 'demain' } }), NOW + 20_000)).status, 400);
  });

  it("l'arrêt efface la position, signale « terminé » puis refuse les envois", async () => {
    const store = new MemoryStore();
    const { id, key } = await create(store, { name: 'x', route: [[7, 47], [7.1, 47.1]] });
    await handleLive(store, request({ method: 'PUT', id, headers: auth(key), body: { position: position() } }), NOW + 1000);
    assert.equal((await handleLive(store, request({ method: 'DELETE', id, headers: auth(key) }), NOW + 5000)).status, 204);
    const get = (await handleLive(store, request({ id }), NOW + 6000)).body as { ended: boolean; position: unknown; route: unknown };
    assert.equal(get.ended, true);
    assert.equal(get.position, null);
    assert.equal(get.route, null);
    assert.equal((await handleLive(store, request({ method: 'PUT', id, headers: auth(key), body: { position: position() } }), NOW + 9000)).status, 403);
    assert.equal((await handleLive(store, request({ id }), NOW + 5000 + ENDED_TTL_MS + 1)).status, 404);
  });

  it('efface un partage 12 h après sa dernière mise à jour', async () => {
    const store = new MemoryStore();
    const { id, key } = await create(store);
    await handleLive(store, request({ method: 'PUT', id, headers: auth(key), body: { position: position() } }), NOW + 1000);
    assert.equal((await handleLive(store, request({ id }), NOW + 1000 + IDLE_TTL_MS - 1)).status, 200);
    assert.equal((await handleLive(store, request({ id }), NOW + 1000 + IDLE_TTL_MS + 1)).status, 404);
    assert.equal(store.size, 0);
  });

  it('rend plusieurs partages d\'un coup pour la sortie de groupe', async () => {
    const store = new MemoryStore();
    const a = await create(store, { name: 'Anne' });
    const b = await create(store, { name: 'Bruno' });
    const missing = 'A'.repeat(22);
    const response = await handleLive(store, request({ query: { ids: `${a.id},${b.id},${missing}` } }), NOW);
    assert.equal(response.status, 200);
    const { shares } = response.body as { shares: Record<string, { name: string } | null> };
    assert.equal(shares[a.id]?.name, 'Anne');
    assert.equal(shares[b.id]?.name, 'Bruno');
    assert.equal(shares[missing], null);
  });

  it('refuse une liste de partages vide, trop longue, en double ou mal formée', async () => {
    const store = new MemoryStore();
    const ids = Array.from({ length: 11 }, (_, i) => String(i).padStart(22, 'A'));
    for (const q of ['', ids.join(','), `${ids[0]},${ids[0]}`, 'court']) {
      assert.equal((await handleLive(store, request({ query: { ids: q } }), NOW)).status, 400, q);
    }
  });

  it('refuse un identifiant mal formé et les méthodes inconnues', async () => {
    const store = new MemoryStore();
    assert.equal((await handleLive(store, request({ id: 'court' }), NOW)).status, 404);
    assert.equal((await handleLive(store, request({ method: 'PATCH' }), NOW)).status, 405);
  });
});
