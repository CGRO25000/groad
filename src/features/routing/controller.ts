import { useEditorStore } from '@/features/routes/editorStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { fetchLeg, RoutingError, warmProfile } from './brouter';
import { profileKey, profileSpec } from './profiles';
import type { PathSegment } from './types';

const MAX_PARALLEL = 4;
const DEBOUNCE_MS = 200;

// Calcule en continu les tronçons manquants du tracé tant que l'éditeur est ouvert.
// Un tronçon obsolète (point déplacé, véhicule changé) voit sa requête annulée ; les autres continuent.
export function startRoutingController(): () => void {
  const editor = useEditorStore;
  const inflight = new Map<string, AbortController>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warmed: string | null = null;

  const run = (segment: PathSegment) => {
    const { activity, terrain, difficulty, avoid, setLeg, setRoutingError } = editor.getState();
    const spec = profileSpec(activity, terrain, difficulty, avoid);
    const controller = new AbortController();
    inflight.set(segment.key, controller);

    fetchLeg(segment.from, segment.to, spec, useSettingsStore.getState().routerUrl, controller.signal, activity)
      .then((leg) => {
        if (controller.signal.aborted) return;
        setLeg(segment.key, leg);
        setRoutingError(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLeg(segment.key, 'failed');
        setRoutingError(error instanceof RoutingError ? error.message : "Impossible de calculer l'itinéraire.");
      })
      .finally(() => {
        if (inflight.get(segment.key) === controller) inflight.delete(segment.key);
        flush();
      });
  };

  const flush = () => {
    const state = editor.getState();
    const enabled = state.active && useSettingsStore.getState().routingConsent;
    const needed = enabled ? state.path.segments.filter((s) => s.state === 'pending') : [];
    const neededKeys = new Set(needed.map((s) => s.key));

    for (const [key, controller] of inflight) {
      if (neededKeys.has(key)) continue;
      controller.abort();
      inflight.delete(key);
    }
    for (const segment of needed) {
      if (inflight.size >= MAX_PARALLEL) break;
      if (!inflight.has(segment.key)) run(segment);
    }
  };

  const schedule = () => {
    clearTimeout(timer);
    const { active, activity, terrain, difficulty, avoid } = editor.getState();
    const settings = useSettingsStore.getState();
    // Le profil du véhicule est envoyé sans attendre la fin de la saisie (une fois par réglage, pas à chaque point déplacé).
    const warmKey = active && settings.routingConsent ? `${settings.routerUrl}|${profileKey(activity, terrain, difficulty, avoid)}` : null;
    if (warmKey !== null && warmKey !== warmed) {
      warmed = warmKey;
      warmProfile(profileSpec(activity, terrain, difficulty, avoid), settings.routerUrl);
    }
    timer = setTimeout(flush, DEBOUNCE_MS);
  };

  const unsubscribeEditor = editor.subscribe((s, prev) => {
    if (
      s.points !== prev.points ||
      s.closed !== prev.closed ||
      s.activity !== prev.activity ||
      s.terrain !== prev.terrain ||
      s.difficulty !== prev.difficulty ||
      s.avoid !== prev.avoid ||
      s.legs !== prev.legs ||
      s.active !== prev.active
    ) {
      schedule();
    }
  });
  const unsubscribeSettings = useSettingsStore.subscribe((s, prev) => {
    if (s.routingConsent !== prev.routingConsent || s.routerUrl !== prev.routerUrl) schedule();
  });
  schedule();

  return () => {
    clearTimeout(timer);
    unsubscribeEditor();
    unsubscribeSettings();
    for (const controller of inflight.values()) controller.abort();
    inflight.clear();
  };
}
