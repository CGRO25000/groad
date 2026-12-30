import { error, isNum, isObject, json, bearer, type ApiRequest, type ApiResponse } from './http.js';
import { sameHash, sha256, type DocStore } from './store.js';

export const SYNC_ID = /^[A-Za-z0-9_-]{22}$/;
// Sauvegarde chiffrée par l'appareil : le serveur ne voit que des octets illisibles.
export const BLOB_MAX_BYTES = 8 * 1024 * 1024;
// Une sauvegarde non renouvelée pendant un an est effacée.
export const SYNC_TTL_MS = 365 * 24 * 3_600_000;

interface SyncDoc {
  authHash: string;
  // Base64 : vecteur d'initialisation et données chiffrées.
  iv: string;
  data: string;
  version: number;
  updatedAt: number;
  expiresAt: number;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const docKey = (id: string) => `sync/${id}`;

// Synchronisation : PUT envoie la sauvegarde chiffrée, GET la rend, DELETE l'efface. L'identifiant et la clé d'accès sont dérivés de la phrase secrète
// sur l'appareil ; la clé de chiffrement, dérivée séparément, ne quitte jamais l'appareil.
export async function handleSync(store: DocStore, req: ApiRequest, now = Date.now()): Promise<ApiResponse> {
  const id = req.id;
  if (!id || !SYNC_ID.test(id)) return error(404, 'Sauvegarde inconnue.');
  const key = bearer(req.headers);

  if (req.method === 'PUT') {
    if (!key) return error(401, 'Clé manquante.');
    if (req.bodyBytes > BLOB_MAX_BYTES * 1.4) return error(413, 'Sauvegarde trop volumineuse.');
    if (!isObject(req.body)) return error(400, 'Requête invalide.');
    const { iv, data, version } = req.body;
    if (typeof iv !== 'string' || typeof data !== 'string' || !BASE64.test(iv) || !BASE64.test(data) || iv.length > 64) return error(400, 'Données invalides.');
    if (Buffer.byteLength(data, 'base64') > BLOB_MAX_BYTES) return error(413, 'Sauvegarde trop volumineuse.');
    const existing = await store.get<SyncDoc>(docKey(id));
    const live = existing && existing.expiresAt > now ? existing : null;
    if (live && !sameHash(live.authHash, sha256(key))) return error(403, 'Clé invalide.');
    await store.put(docKey(id), {
      authHash: sha256(key),
      iv,
      data,
      version: isNum(version) ? Math.round(version) : 1,
      updatedAt: now,
      expiresAt: now + SYNC_TTL_MS,
    } satisfies SyncDoc);
    return json(200, { updatedAt: now });
  }

  if (req.method === 'GET' || req.method === 'DELETE') {
    if (!key) return error(401, 'Clé manquante.');
    const doc = await store.get<SyncDoc>(docKey(id));
    if (!doc || doc.expiresAt <= now) return error(404, 'Sauvegarde inconnue.');
    if (!sameHash(doc.authHash, sha256(key))) return error(403, 'Clé invalide.');
    if (req.method === 'DELETE') {
      await store.delete(docKey(id));
      return json(204);
    }
    return json(200, { iv: doc.iv, data: doc.data, version: doc.version, updatedAt: doc.updatedAt });
  }

  return error(405, 'Méthode non autorisée.');
}
