import { cloudConfigured } from '@/features/cloud/config';
import { CloudError, rpc } from '@/features/cloud/rpc';
import { isNative } from '@/lib/platform';
import { parseCreated, parseGroup, parseSnapshot, type Created, type LivePosition, type LiveSnapshot } from './liveCore';
import type { LngLat } from '@/lib/geo';

// Service de suivi en direct : la base en ligne (Supabase) quand elle est configurée ; sinon par défaut sur le même site (/api/live),
// ou à l'adresse VITE_LIVE_API_URL (elle doit alors autoriser l'origine de l'application).
export const LIVE_API: string = ((import.meta.env.VITE_LIVE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '/api/live') as string;

const TIMEOUT_MS = 15_000;

const NOT_CONFIGURED = "Le suivi en direct n'est pas disponible dans cette version : le service en ligne n'est pas configuré.";

export class LiveApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function statusError(status: number): LiveApiError {
  if (status === 404 || status === 405) return new LiveApiError("Le suivi en direct n'est pas disponible ici, ou ce partage n'existe plus.", status);
  if (status === 401 || status === 403) return new LiveApiError('Ce partage a pris fin ou la clé est invalide.', status);
  if (status === 429) return new LiveApiError('Trop de requêtes : nouvel essai dans un instant.', 429);
  if (status === 0) return new LiveApiError('Le service de suivi est injoignable.', 0);
  return new LiveApiError('Le service de suivi a répondu par une erreur.', status);
}

async function call(path: string, init: RequestInit, key?: string, signal?: AbortSignal): Promise<Response> {
  // L'application Android n'a pas de site : sans service en ligne configuré, /api/live n'existe pas.
  if (isNative() && LIVE_API.startsWith('/')) throw new LiveApiError(NOT_CONFIGURED, 404);
  const headers = new Headers(init.headers);
  if (key) headers.set('Authorization', `Bearer ${key}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const forward = () => controller.abort();
  signal?.addEventListener('abort', forward);
  let response: Response;
  try {
    response = await fetch(`${LIVE_API}${path}`, { ...init, headers, cache: 'no-store', signal: controller.signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new LiveApiError('Le service de suivi est injoignable.', 0);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forward);
  }
  if (!response.ok) throw statusError(response.status);
  // Un hébergeur statique répond « 200 » avec la page d'accueil quand /api/live n'existe pas.
  if ((init.method === 'GET' || init.method === 'POST') && !/json/i.test(response.headers.get('Content-Type') ?? '')) throw new LiveApiError(NOT_CONFIGURED, 404);
  return response;
}

// Fonction de la base en ligne : mêmes erreurs que le service HTTP, pour que le reste de l'application n'ait pas à distinguer les deux.
async function cloudCall(fn: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  try {
    return await rpc(fn, args, { signal, timeoutMs: TIMEOUT_MS });
  } catch (error) {
    if (signal?.aborted || !(error instanceof CloudError)) throw error;
    throw statusError(error.status);
  }
}

export async function createSession(input: { name: string; route: LngLat[] | null; returnBy?: number | null }): Promise<Created> {
  const body = { name: input.name, route: input.route, ...(input.returnBy != null ? { returnBy: input.returnBy } : {}) };
  const json = cloudConfigured
    ? await cloudCall('live_create', { p_name: body.name, p_route: body.route, ...(body.returnBy !== undefined ? { p_return_by: body.returnBy } : {}) })
    : await (await call('', { method: 'POST', body: JSON.stringify(body) })).json().catch(() => null);
  const created = parseCreated(json);
  if (!created) throw new LiveApiError('Réponse inattendue du service de suivi.', 502);
  return created;
}

// extra : tracé suivi et heure de retour, envoyés seulement quand ils changent (undefined : inchangé, null : effacé).
export async function sendPosition(id: string, key: string, position: LivePosition, extra: { route?: LngLat[] | null; returnBy?: number | null } = {}): Promise<void> {
  const body: Record<string, unknown> = { position };
  if (extra.route !== undefined) body.route = extra.route;
  if (extra.returnBy !== undefined) body.returnBy = extra.returnBy;
  if (cloudConfigured) await cloudCall('live_update', { p_id: id, p_key: key, p_body: body });
  else await call(`/${id}`, { method: 'PUT', body: JSON.stringify(body) }, key);
}

export async function endSession(id: string, key: string): Promise<void> {
  if (cloudConfigured) await cloudCall('live_end', { p_id: id, p_key: key });
  else await call(`/${id}`, { method: 'DELETE' }, key);
}

export async function fetchSnapshot(id: string, signal?: AbortSignal): Promise<LiveSnapshot> {
  const json = cloudConfigured ? await cloudCall('live_read', { p_id: id }, signal) : await (await call(`/${id}`, { method: 'GET' }, undefined, signal)).json().catch(() => null);
  const snapshot = parseSnapshot(json);
  if (!snapshot) throw new LiveApiError('Réponse inattendue du service de suivi.', 502);
  return snapshot;
}

// Plusieurs partages d'un coup (sortie de groupe) : un instantané par identifiant, null pour un partage terminé ou inconnu.
export async function fetchGroup(ids: string[], signal?: AbortSignal): Promise<Record<string, LiveSnapshot | null>> {
  const json = cloudConfigured
    ? await cloudCall('live_read_group', { p_ids: ids }, signal)
    : await (await call(`?ids=${ids.map(encodeURIComponent).join(',')}`, { method: 'GET' }, undefined, signal)).json().catch(() => null);
  const group = parseGroup(json, ids);
  if (!group) throw new LiveApiError('Réponse inattendue du service de suivi.', 502);
  return group;
}
