import { parseCreated, parseGroup, parseSnapshot, type Created, type LivePosition, type LiveSnapshot } from './liveCore';
import type { LngLat } from '@/lib/geo';

// Service de suivi en direct : par défaut sur le même site (/api/live) ; VITE_LIVE_API_URL en désigne un autre (il doit alors autoriser l'origine de l'application).
export const LIVE_API: string = ((import.meta.env.VITE_LIVE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '/api/live') as string;

const TIMEOUT_MS = 15_000;

export class LiveApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call(path: string, init: RequestInit, key?: string, signal?: AbortSignal): Promise<Response> {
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
  if (response.ok) return response;
  if (response.status === 404 || response.status === 405) throw new LiveApiError("Le suivi en direct n'est pas disponible ici, ou ce partage n'existe plus.", response.status);
  if (response.status === 401 || response.status === 403) throw new LiveApiError('Ce partage a pris fin ou la clé est invalide.', response.status);
  if (response.status === 429) throw new LiveApiError('Trop de requêtes : nouvel essai dans un instant.', 429);
  throw new LiveApiError('Le service de suivi a répondu par une erreur.', response.status);
}

export async function createSession(input: { name: string; route: LngLat[] | null; returnBy?: number | null }): Promise<Created> {
  const body = { name: input.name, route: input.route, ...(input.returnBy != null ? { returnBy: input.returnBy } : {}) };
  const response = await call('', { method: 'POST', body: JSON.stringify(body) });
  const created = parseCreated(await response.json().catch(() => null));
  if (!created) throw new LiveApiError('Réponse inattendue du service de suivi.', 502);
  return created;
}

// extra : tracé suivi et heure de retour, envoyés seulement quand ils changent (undefined : inchangé, null : effacé).
export async function sendPosition(id: string, key: string, position: LivePosition, extra: { route?: LngLat[] | null; returnBy?: number | null } = {}): Promise<void> {
  const body: Record<string, unknown> = { position };
  if (extra.route !== undefined) body.route = extra.route;
  if (extra.returnBy !== undefined) body.returnBy = extra.returnBy;
  await call(`/${id}`, { method: 'PUT', body: JSON.stringify(body) }, key);
}

export async function endSession(id: string, key: string): Promise<void> {
  await call(`/${id}`, { method: 'DELETE' }, key);
}

export async function fetchSnapshot(id: string, signal?: AbortSignal): Promise<LiveSnapshot> {
  const response = await call(`/${id}`, { method: 'GET' }, undefined, signal);
  const snapshot = parseSnapshot(await response.json().catch(() => null));
  if (!snapshot) throw new LiveApiError('Réponse inattendue du service de suivi.', 502);
  return snapshot;
}

// Plusieurs partages d'un coup (sortie de groupe) : un instantané par identifiant, null pour un partage terminé ou inconnu.
export async function fetchGroup(ids: string[], signal?: AbortSignal): Promise<Record<string, LiveSnapshot | null>> {
  const response = await call(`?ids=${ids.map(encodeURIComponent).join(',')}`, { method: 'GET' }, undefined, signal);
  const group = parseGroup(await response.json().catch(() => null), ids);
  if (!group) throw new LiveApiError('Réponse inattendue du service de suivi.', 502);
  return group;
}
