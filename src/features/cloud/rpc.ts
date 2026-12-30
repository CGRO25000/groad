import { isNative } from '@/lib/platform';
import { CLOUD_KEY, CLOUD_URL } from './config';

// Les fonctions de la base renvoient toujours un objet JSON ; { error } désigne un refus, avec le même sens que les codes HTTP de l'ancien service.
const STATUS_OF: Record<string, number> = { invalid: 400, unauthorized: 401, forbidden: 403, consent_required: 403, too_young: 403, not_found: 404, active_subscription: 409, too_big: 413, rate_limited: 429 };

export class CloudError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'CloudError';
  }
}

export interface RpcOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  // Envoi qui doit aboutir même si la page se ferme.
  keepalive?: boolean;
}

interface Reply {
  status: number;
  body: unknown;
}

// Jeton du compte connecté, ou null (anonyme). Défini par le module de compte, qui charge le client Supabase seulement s'il y a une session.
let tokenSource: () => Promise<string | null> = async () => null;
export const setTokenSource = (source: () => Promise<string | null>): void => {
  tokenSource = source;
};

async function headersFor(): Promise<Record<string, string>> {
  const token = await tokenSource().catch(() => null);
  const headers: Record<string, string> = { apikey: CLOUD_KEY ?? '', 'Content-Type': 'application/json', Accept: 'application/json' };
  // Une clé « publishable » n'est pas un JWT : elle ne sert que d'identifiant d'application.
  const bearer = token ?? (CLOUD_KEY?.startsWith('eyJ') ? CLOUD_KEY : null);
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  return headers;
}

// Sous Android, la WebView freine les requêtes qui partent en arrière-plan au bout de quelques minutes (écran verrouillé) : le client HTTP natif n'a pas cette limite.
async function nativePost(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<Reply> {
  const { CapacitorHttp } = await import('@capacitor/core');
  const response = await CapacitorHttp.post({ url, headers, data: body, connectTimeout: timeoutMs, readTimeout: timeoutMs });
  return { status: response.status, body: response.data };
}

async function webPost(url: string, headers: Record<string, string>, body: unknown, options: RpcOptions): Promise<Reply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  const forward = () => controller.abort();
  options.signal?.addEventListener('abort', forward);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      keepalive: options.keepalive,
      signal: controller.signal,
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', forward);
  }
}

export async function rpc<T = Record<string, unknown>>(fn: string, args: Record<string, unknown> = {}, options: RpcOptions = {}): Promise<T> {
  if (!CLOUD_URL) throw new CloudError("Le service en ligne n'est pas configuré.", 'not_configured', 0);
  const url = `${CLOUD_URL}/rest/v1/rpc/${fn}`;
  const headers = await headersFor();
  let reply: Reply;
  try {
    reply = isNative() ? await nativePost(url, headers, args, options.timeoutMs ?? 15_000) : await webPost(url, headers, args, options);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new CloudError('Le service en ligne est injoignable.', 'network', 0);
  }
  const body = reply.body as { error?: unknown; code?: unknown; message?: unknown } | null;
  if (reply.status >= 200 && reply.status < 300) {
    if (body && typeof body === 'object' && typeof body.error === 'string') {
      throw new CloudError(body.error, body.error, STATUS_OF[body.error] ?? 400);
    }
    return reply.body as T;
  }
  const message = typeof body?.message === 'string' ? body.message : 'Le service en ligne a répondu par une erreur.';
  throw new CloudError(message, typeof body?.code === 'string' ? body.code : 'http', reply.status);
}
