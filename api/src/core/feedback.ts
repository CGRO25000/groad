import { randomBytes } from 'node:crypto';
import { error, isNum, isObject, json, type ApiRequest, type ApiResponse } from './http.js';
import { sha256, type DocStore } from './store.js';

export const KINDS = ['idea', 'problem', 'other', 'crash'] as const;
export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 2000;
export const CONTACT_MAX = 120;
export const BODY_MAX_BYTES = 16 * 1024;
// Cinq messages par heure et par adresse : assez pour un utilisateur, trop peu pour inonder la boîte.
export const RATE_LIMIT = 5;
export const RATE_WINDOW_MS = 3_600_000;

interface RateDoc {
  count: number;
  resetAt: number;
}

const clean = (value: string, max: number): string => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);

// Informations techniques facultatives : seulement des champs connus, textes bornés.
function cleanApp(value: unknown): Record<string, string | boolean> | null {
  if (!isObject(value)) return null;
  const out: Record<string, string | boolean> = {};
  for (const key of ['app', 'browser', 'screen', 'language'] as const) {
    const v = value[key];
    if (typeof v === 'string') out[key] = clean(v, 300);
  }
  for (const key of ['online', 'installed'] as const) {
    const v = value[key];
    if (typeof v === 'boolean') out[key] = v;
  }
  return out;
}

// Reçoit une suggestion ou un rapport de plantage (POST JSON { kind, message, contact, createdAt, app }) et le garde dans le stockage.
export async function handleFeedback(store: DocStore, req: ApiRequest, now = Date.now(), salt = ''): Promise<ApiResponse> {
  if (req.method !== 'POST') return error(405, 'Méthode non autorisée.');
  if (req.bodyBytes > BODY_MAX_BYTES) return error(413, 'Requête trop volumineuse.');
  if (!isObject(req.body)) return error(400, 'Requête invalide.');
  const { kind, message, contact, createdAt, app } = req.body;
  if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) return error(400, 'Type inconnu.');
  if (typeof message !== 'string') return error(400, 'Message manquant.');
  const text = clean(message, MESSAGE_MAX);
  if (text.length < MESSAGE_MIN) return error(400, 'Message trop court.');
  if (contact !== null && contact !== undefined && typeof contact !== 'string') return error(400, 'Contact invalide.');

  const rateKey = `rate/${sha256(`${salt}|${req.ip}`).slice(0, 32)}`;
  const rate = await store.get<RateDoc>(rateKey);
  const window: RateDoc = rate && rate.resetAt > now ? rate : { count: 0, resetAt: now + RATE_WINDOW_MS };
  if (window.count >= RATE_LIMIT) return error(429, 'Trop de messages : réessayez plus tard.');
  window.count++;
  await store.put(rateKey, window);

  const id = `${now}-${randomBytes(4).toString('hex')}`;
  await store.put(`feedback/${id}`, {
    kind,
    message: text,
    contact: typeof contact === 'string' ? clean(contact, CONTACT_MAX) || null : null,
    createdAt: isNum(createdAt) ? Math.round(createdAt) : null,
    receivedAt: now,
    app: cleanApp(app),
  });
  return json(204);
}
