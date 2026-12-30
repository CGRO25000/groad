import type { Encrypted } from './syncCrypto';

// Service de synchronisation : par défaut sur le même site (/api/sync) ; VITE_SYNC_API_URL en désigne un autre (CORS requis).
export const SYNC_API: string = ((import.meta.env.VITE_SYNC_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '/api/sync') as string;

const TIMEOUT_MS = 120_000;

export class SyncApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call(id: string, authKey: string, init: RequestInit): Promise<Response> {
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
  if (response.ok) return response;
  if (response.status === 404) throw new SyncApiError('Aucune sauvegarde synchronisée avec ce code.', 404);
  if (response.status === 401 || response.status === 403) throw new SyncApiError('Ce code est refusé par le service.', response.status);
  if (response.status === 413) throw new SyncApiError('La sauvegarde est trop volumineuse pour la synchronisation (8 Mo maximum).', 413);
  if (response.status === 429) throw new SyncApiError('Trop de requêtes : réessayez dans un instant.', 429);
  throw new SyncApiError('Le service de synchronisation a répondu par une erreur.', response.status);
}

export async function putBackup(id: string, authKey: string, payload: Encrypted): Promise<number> {
  const response = await call(id, authKey, { method: 'PUT', body: JSON.stringify({ ...payload, version: 1 }) });
  const json = (await response.json().catch(() => null)) as { updatedAt?: unknown } | null;
  return typeof json?.updatedAt === 'number' ? json.updatedAt : Date.now();
}

export interface Remote extends Encrypted {
  updatedAt: number;
}

export async function getBackup(id: string, authKey: string): Promise<Remote> {
  const response = await call(id, authKey, { method: 'GET' });
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!json || typeof json.iv !== 'string' || typeof json.data !== 'string' || typeof json.updatedAt !== 'number') {
    throw new SyncApiError('Réponse inattendue du service de synchronisation.', 502);
  }
  return { iv: json.iv, data: json.data, updatedAt: json.updatedAt };
}

export async function deleteBackup(id: string, authKey: string): Promise<void> {
  await call(id, authKey, { method: 'DELETE' });
}
