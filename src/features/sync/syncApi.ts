import { cloudConfigured } from '@/features/cloud/config';
import { CloudError, rpc } from '@/features/cloud/rpc';
import { isNative } from '@/lib/platform';
import type { Encrypted } from './syncCrypto';

// Service de synchronisation : la base en ligne (Supabase) quand elle est configurée ; sinon par défaut sur le même site (/api/sync),
// ou à l'adresse VITE_SYNC_API_URL (CORS requis).
export const SYNC_API: string = ((import.meta.env.VITE_SYNC_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '/api/sync') as string;

const TIMEOUT_MS = 120_000;

const NOT_CONFIGURED = "La synchronisation n'est pas disponible dans cette version : le service en ligne n'est pas configuré.";

export class SyncApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function statusError(status: number): SyncApiError {
  if (status === 404) return new SyncApiError('Aucune sauvegarde synchronisée avec ce code.', 404);
  if (status === 401 || status === 403) return new SyncApiError('Ce code est refusé par le service.', status);
  if (status === 413) return new SyncApiError('La sauvegarde est trop volumineuse pour la synchronisation (8 Mo maximum).', 413);
  if (status === 429) return new SyncApiError('Trop de requêtes : réessayez dans un instant.', 429);
  if (status === 0) return new SyncApiError('Le service de synchronisation est injoignable.', 0);
  return new SyncApiError('Le service de synchronisation a répondu par une erreur.', status);
}

async function call(id: string, authKey: string, init: RequestInit): Promise<Response> {
  // L'application Android n'a pas de site : sans service en ligne configuré, /api/sync n'existe pas.
  if (isNative() && SYNC_API.startsWith('/')) throw new SyncApiError(NOT_CONFIGURED, 404);
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${authKey}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${SYNC_API}/${id}`, { ...init, headers, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal });
  } catch {
    throw new SyncApiError('Le service de synchronisation est injoignable.', 0);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw statusError(response.status);
  // Un hébergeur statique répond « 200 » avec la page d'accueil quand /api/sync n'existe pas.
  if (init.method !== 'DELETE' && !/json/i.test(response.headers.get('Content-Type') ?? '')) throw new SyncApiError(NOT_CONFIGURED, 404);
  return response;
}

// Fonction de la base en ligne : la clé d'accès (dérivée de la phrase secrète) est comparée par empreinte, jamais gardée.
async function cloudCall(fn: string, args: Record<string, unknown>): Promise<unknown> {
  try {
    return await rpc(fn, args, { timeoutMs: TIMEOUT_MS });
  } catch (error) {
    if (!(error instanceof CloudError)) throw error;
    throw statusError(error.status);
  }
}

export async function putBackup(id: string, authKey: string, payload: Encrypted): Promise<number> {
  const json = cloudConfigured
    ? await cloudCall('sync_put', { p_id: id, p_auth: authKey, p_iv: payload.iv, p_data: payload.data, p_version: 1 })
    : await (await call(id, authKey, { method: 'PUT', body: JSON.stringify({ ...payload, version: 1 }) })).json().catch(() => null);
  const reply = json as { updatedAt?: unknown } | null;
  return typeof reply?.updatedAt === 'number' ? reply.updatedAt : Date.now();
}

export interface Remote extends Encrypted {
  updatedAt: number;
}

export async function getBackup(id: string, authKey: string): Promise<Remote> {
  const json = (cloudConfigured ? await cloudCall('sync_get', { p_id: id, p_auth: authKey }) : await (await call(id, authKey, { method: 'GET' })).json().catch(() => null)) as Record<string, unknown> | null;
  if (!json || typeof json.iv !== 'string' || typeof json.data !== 'string' || typeof json.updatedAt !== 'number') {
    throw new SyncApiError('Réponse inattendue du service de synchronisation.', 502);
  }
  return { iv: json.iv, data: json.data, updatedAt: json.updatedAt };
}

export async function deleteBackup(id: string, authKey: string): Promise<void> {
  if (cloudConfigured) await cloudCall('sync_delete', { p_id: id, p_auth: authKey });
  else await call(id, authKey, { method: 'DELETE' });
}
