import { useSettingsStore } from '@/features/settings/settingsStore';
import { platformName } from '@/lib/platform';
import { cloudConfigured } from './config';
import { deviceId } from './device';
import { CloudError, rpc } from './rpc';

// Statistiques d'usage : quelques noms d'événements (« navigation lancée », « panneau ouvert »…), sans position, sans contenu, sans nom de parcours.
// Elles ne partent que si la personne les a acceptées (réglage « usageStats ») et si le service en ligne est configuré.
export type EventProps = Record<string, string | number | boolean>;

interface QueuedEvent {
  name: string;
  at: number;
  props?: EventProps;
}

const NAME = /^[a-z][a-z0-9_.:-]{0,59}$/;
const PROP_NAME = /^[a-z][a-z0-9_]{0,29}$/;
const MAX_QUEUE = 100;
const BATCH = 50;
const FLUSH_EVERY_MS = 60_000;
const FLUSH_AT = 20;
const MAX_PROPS = 8;

let queue: QueuedEvent[] = [];
let flushing = false;

export const statsEnabled = (): boolean => cloudConfigured && useSettingsStore.getState().usageStats;

// Valeurs simples et courtes seulement : un texte libre ne doit pas pouvoir y glisser un nom ou un lieu.
export function cleanProps(props: Record<string, unknown> | undefined): EventProps | undefined {
  if (!props) return undefined;
  const out: EventProps = {};
  for (const [key, value] of Object.entries(props)) {
    if (Object.keys(out).length >= MAX_PROPS) break;
    if (!PROP_NAME.test(key)) continue;
    if (typeof value === 'boolean') out[key] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = Math.round(value * 100) / 100;
    else if (typeof value === 'string' && /^[\w.:-]{1,40}$/.test(value)) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function track(name: string, props?: Record<string, unknown>, now = Date.now()): void {
  if (!NAME.test(name) || !statsEnabled()) return;
  const event: QueuedEvent = { name, at: now };
  const clean = cleanProps(props);
  if (clean) event.props = clean;
  queue.push(event);
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  if (queue.length >= FLUSH_AT) void flushEvents();
}

export async function flushEvents(keepalive = false): Promise<void> {
  if (!statsEnabled()) {
    queue = [];
    return;
  }
  if (flushing || queue.length === 0) return;
  flushing = true;
  const batch = queue.splice(0, BATCH);
  try {
    await rpc('log_events', { p_device: deviceId(), p_app: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null, p_platform: platformName(), p_events: batch }, { keepalive });
  } catch (error) {
    // Un refus du service (trop d'envois, requête invalide) ne se rejoue pas ; une panne réseau, si.
    const refused = error instanceof CloudError && (error.code === 'invalid' || error.code === 'rate_limited');
    if (!refused) queue = [...batch, ...queue].slice(-MAX_QUEUE);
  } finally {
    flushing = false;
  }
}

export function startTelemetry(): () => void {
  const timer = setInterval(() => void flushEvents(), FLUSH_EVERY_MS);
  const onHide = () => {
    if (document.visibilityState === 'hidden') void flushEvents(true);
  };
  document.addEventListener('visibilitychange', onHide);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onHide);
  };
}

// Pour les tests.
export const pendingEvents = (): QueuedEvent[] => queue;
export const resetEvents = (): void => {
  queue = [];
  flushing = false;
};
