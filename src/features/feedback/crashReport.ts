import { cloudConfigured } from '@/features/cloud/config';
import { deviceId } from '@/features/cloud/device';
import { rpc } from '@/features/cloud/rpc';
import { FEEDBACK_URL, MESSAGE_MAX, techInfo } from './feedback';

export const CRASH_FLAG_KEY = 'groad:crash-reports';
// Au plus un rapport par ce délai, pour qu'une boucle d'erreurs n'inonde pas le service.
const MIN_GAP_MS = 10 * 60_000;

let lastSentAt = 0;

// Réglage de l'appareil (pas du profil : l'écran d'erreur s'affiche avant tout profil). Désactivé par défaut.
export function crashReportsEnabled(): boolean {
  try {
    return localStorage.getItem(CRASH_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCrashReports(on: boolean): void {
  try {
    if (on) localStorage.setItem(CRASH_FLAG_KEY, '1');
    else localStorage.removeItem(CRASH_FLAG_KEY);
  } catch {
    // Stockage refusé : le réglage ne tient pas, aucun rapport ne part.
  }
}

export const crashReportsAvailable = (): boolean => cloudConfigured || FEEDBACK_URL !== '';

// Retire ce qui pourrait trahir un lieu ou une personne : coordonnées décimales, adresses électroniques, identifiants de suivi en direct dans les adresses.
export function redact(text: string): string {
  return text
    .replace(/-?\d{1,3}\.\d{4,}/g, '<nombre>')
    .replace(/[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+/g, '<adresse>')
    .replace(/(live\.html#)[A-Za-z0-9_,-]+/g, '$1<id>');
}

export function crashMessage(error: unknown, componentStack?: string | null): string {
  const e = error instanceof Error ? error : new Error(String(error));
  const parts = [`${e.name}: ${e.message}`, (e.stack ?? '').split('\n').slice(1, 8).join('\n'), componentStack ? `Composants :${componentStack.split('\n').slice(0, 6).join('\n')}` : ''];
  return redact(parts.filter(Boolean).join('\n')).slice(0, MESSAGE_MAX);
}

// Envoie un rapport technique, seulement si l'utilisateur l'a accepté et qu'un service de réception est configuré. Ne lève jamais d'erreur.
export function sendCrashReport(error: unknown, componentStack?: string | null, now = Date.now()): void {
  if (!crashReportsEnabled() || !crashReportsAvailable() || now - lastSentAt < MIN_GAP_MS) return;
  lastSentAt = now;
  try {
    if (cloudConfigured) {
      void rpc('submit_feedback', { p_kind: 'crash', p_message: crashMessage(error, componentStack), p_contact: null, p_created_at: now, p_app: techInfo(), p_device: deviceId() }, { keepalive: true }).catch(() => {});
      return;
    }
    void fetch(FEEDBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'crash', message: crashMessage(error, componentStack), contact: null, createdAt: now, app: techInfo() }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Rien à faire : un rapport manqué ne doit pas aggraver le plantage.
  }
}
