import type { HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { BlobDocStore } from './core/blobStore.js';
import type { ApiRequest, ApiResponse } from './core/http.js';
import { MemoryStore, type DocStore } from './core/store.js';

let store: DocStore | null = null;

// Azure Blob si GROAD_STORAGE_CONNECTION est défini ; sinon la mémoire du processus (développement : tout est perdu au redémarrage).
export function getStore(context?: InvocationContext): DocStore {
  if (store) return store;
  const connection = process.env['GROAD_STORAGE_CONNECTION'] ?? process.env['AzureWebJobsStorage'];
  if (connection && connection !== 'UseDevelopmentStorage=true') {
    store = new BlobDocStore(connection, process.env['GROAD_STORAGE_CONTAINER'] || 'groad');
  } else {
    context?.warn('GROAD_STORAGE_CONNECTION absent : stockage en mémoire, réservé au développement.');
    store = new MemoryStore();
  }
  return store;
}

// Origine autorisée en plus du site lui-même (service d'API hébergé ailleurs que l'application).
const allowedOrigin = () => (process.env['GROAD_ALLOWED_ORIGIN'] ?? '').trim();

function clientIp(request: HttpRequest): string {
  const forwarded = request.headers.get('x-forwarded-for') ?? '';
  const first = (forwarded.split(',')[0] ?? '').trim();
  return first.replace(/:\d+$/, '') || 'inconnue';
}

async function toApiRequest(request: HttpRequest, id: string | null): Promise<ApiRequest> {
  const text = await request.text().catch(() => '');
  let body: unknown;
  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  return {
    method: request.method.toUpperCase(),
    id,
    query: Object.fromEntries(request.query.entries()),
    headers,
    body,
    bodyBytes: Buffer.byteLength(text, 'utf8'),
    ip: clientIp(request),
  };
}

function responseHeaders(request: HttpRequest): Record<string, string> {
  const headers: Record<string, string> = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Type': 'application/json; charset=utf-8',
  };
  const origin = request.headers.get('origin');
  const allowed = allowedOrigin();
  if (origin && allowed && origin === allowed) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
    headers['Access-Control-Max-Age'] = '600';
    headers['Vary'] = 'Origin';
  }
  return headers;
}

export async function serve(
  request: HttpRequest,
  context: InvocationContext,
  handler: (req: ApiRequest) => Promise<ApiResponse>,
): Promise<HttpResponseInit> {
  const headers = responseHeaders(request);
  if (request.method.toUpperCase() === 'OPTIONS') return { status: 204, headers };
  try {
    const result = await handler(await toApiRequest(request, request.params['id'] ?? null));
    return result.body === undefined ? { status: result.status, headers } : { status: result.status, headers, body: JSON.stringify(result.body) };
  } catch (error) {
    context.error('Erreur inattendue', error);
    return { status: 500, headers, body: JSON.stringify({ error: 'Erreur du serveur.' }) };
  }
}
