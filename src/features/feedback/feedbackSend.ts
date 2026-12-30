import { cloudConfigured } from '@/features/cloud/config';
import { deviceId } from '@/features/cloud/device';
import { CloudError, rpc } from '@/features/cloud/rpc';
import { FEEDBACK_URL, payloadOf, type Suggestion, type TechInfo } from './feedback';

const TIMEOUT_MS = 15_000;

export class FeedbackError extends Error {
  constructor(
    message: string,
    // Vrai quand réessayer plus tard a un sens (réseau, serveur) ; faux quand le service refuse le message.
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

// Service en ligne : la fonction de la base valide, limite le débit et enregistre la suggestion.
async function sendToCloud(item: Suggestion, tech: TechInfo | null): Promise<void> {
  const body = payloadOf(item, tech);
  try {
    await rpc('submit_feedback', { p_kind: body.kind, p_message: body.message, p_contact: body.contact, p_created_at: body.createdAt, p_app: body.app, p_device: deviceId() }, { timeoutMs: TIMEOUT_MS });
  } catch (error) {
    if (!(error instanceof CloudError)) throw error;
    if (error.code === 'rate_limited') throw new FeedbackError('Trop de messages : réessayez dans un moment.', true);
    if (error.code === 'invalid') throw new FeedbackError('Le service de suggestions a refusé ce message.', false);
    throw new FeedbackError(error.status === 0 ? 'Le service de suggestions est injoignable.' : 'Le service de suggestions a répondu par une erreur.', true);
  }
}

// Confie la suggestion au service de réception. Aucun cookie ni référent : seuls le message, le contact donné et les informations cochées partent.
export async function sendSuggestion(item: Suggestion, tech: TechInfo | null): Promise<void> {
  if (cloudConfigured) return sendToCloud(item, tech);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(FEEDBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadOf(item, tech)),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch {
    throw new FeedbackError('Le service de suggestions est injoignable.', true);
  } finally {
    clearTimeout(timer);
  }
  if (response.ok) return;
  if (response.status === 429) throw new FeedbackError('Trop de messages : réessayez dans un moment.', true);
  if (response.status >= 500) throw new FeedbackError('Le service de suggestions a répondu par une erreur.', true);
  throw new FeedbackError('Le service de suggestions a refusé ce message.', false);
}
