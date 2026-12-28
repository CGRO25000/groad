import { busyReason } from '@/app/modes';
import { useUiStore } from '@/app/uiStore';
import { useToastStore } from '@/components/toastStore';
import { useDisplayStore } from '@/features/display/displayStore';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore, type Fix } from '@/features/gps/gpsStore';
import { newIdentity } from '@/features/identity/assign';
import { fitPoints } from '@/features/map/camera';
import { startNavigation } from '@/features/navigation/navController';
import { defaultActivity } from '@/features/routes/defaults';
import { newId, useRoutesStore } from '@/features/routes/routesStore';
import { fetchLeg, RoutingError, warmProfile } from '@/features/routing/brouter';
import { routePath } from '@/features/routing/path';
import { profileSpec } from '@/features/routing/profiles';
import { useSettingsStore } from '@/features/settings/settingsStore';
import type { LngLat } from '@/lib/geo';
import { buildQuickRoute, shortName } from './quickRoute';
import { useQuickNavStore } from './quickNavStore';

const store = useQuickNavStore;
// Une position de cette précision, récente, suffit : le moteur accroche de toute façon le départ à la voie la plus proche.
const GOOD_ACCURACY_M = 150;
const FRESH_FIX_MS = 60_000;
const FIX_WAIT_MS = 5000;

let run = 0;
let abort: AbortController | null = null;

export function openQuickNav(): void {
  const busy = busyReason('quick');
  if (busy) {
    useToastStore.getState().push({ kind: 'info', message: busy });
    return;
  }
  useUiStore.getState().closePanel();
  useDisplayStore.getState().hide();
  const gps = useGpsStore.getState();
  if (gps.status === 'off' || gps.status === 'denied' || gps.status === 'unavailable') startGps();
  store.getState().open(defaultActivity());
}

// Ouvre « Naviguer » avec ce point pour destination : l'itinéraire se calcule aussitôt. Faux si une autre activité (édition, enregistrement, navigation) occupe l'écran.
export function navigateToPoint(lngLat: LngLat, label = 'Point sur la carte'): boolean {
  openQuickNav();
  if (!store.getState().active) return false;
  store.getState().setDestination({ lngLat, label });
  return true;
}

export function closeQuickNav(): void {
  abort?.abort();
  run++;
  store.getState().close();
}

// Position précise si elle arrive vite, sinon la meilleure connue ; null sans signal.
function waitForFix(signal: AbortSignal): Promise<Fix | null> {
  return new Promise((resolve) => {
    const good = (fix: Fix | null) => fix !== null && fix.accuracy <= GOOD_ACCURACY_M && Date.now() - fix.timestamp < FRESH_FIX_MS;
    if (good(useGpsStore.getState().fix)) return resolve(useGpsStore.getState().fix);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      unsubscribe();
      clearTimeout(timer);
      resolve(useGpsStore.getState().fix);
    };
    const unsubscribe = useGpsStore.subscribe((s) => {
      if (good(s.fix) || s.status === 'denied' || s.status === 'unavailable') finish();
    });
    timer = setTimeout(finish, FIX_WAIT_MS);
    signal.addEventListener('abort', finish, { once: true });
  });
}

// Calcule l'itinéraire de la position actuelle vers la destination choisie.
export async function computeQuickRoute(): Promise<void> {
  const state = store.getState();
  const { destination, activity, terrain } = state;
  abort?.abort();
  const controller = new AbortController();
  abort = controller;
  const id = ++run;

  if (!destination || !useSettingsStore.getState().routingConsent) {
    state.patch({ status: 'idle', route: null, error: null });
    return;
  }

  state.patch({ status: 'locating', route: null, error: null });
  const spec = profileSpec(activity, terrain, 'medium');
  const routerUrl = useSettingsStore.getState().routerUrl;
  // Le profil du véhicule part pendant que l'on attend la position.
  warmProfile(spec, routerUrl);
  const fix = await waitForFix(controller.signal);
  if (id !== run) return;
  if (!fix) {
    store.getState().patch({ status: 'error', error: 'Position introuvable : activez la localisation.' });
    return;
  }

  store.getState().patch({ status: 'computing' });
  const from: LngLat = [fix.lng, fix.lat];
  try {
    const leg = await fetchLeg(from, destination.lngLat, spec, routerUrl, controller.signal, activity);
    if (id !== run) return;
    const route = buildQuickRoute({ from, to: destination.lngLat, label: destination.label, activity, terrain, leg, now: Date.now() });
    store.getState().patch({ status: 'ready', route });
    // La feuille s'agrandit avec le résultat : on cadre une fois sa hauteur connue.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (id === run) fitPoints(routePath(route), 'left');
    }));
  } catch (error) {
    if (id !== run || controller.signal.aborted) return;
    store.getState().patch({
      status: 'error',
      error: error instanceof RoutingError ? error.message : "Impossible de calculer l'itinéraire.",
    });
  }
}

export function startQuickNavigation(): boolean {
  const { route, destination } = store.getState();
  if (!route || !destination) return false;
  store.getState().pushRecent(destination);
  closeQuickNav();
  return startNavigation({ kind: 'route', route });
}

// Garde l'itinéraire dans Mes parcours.
export async function saveQuickRoute(): Promise<boolean> {
  const { route, destination } = store.getState();
  if (!route || !destination) return false;
  const saved = { ...route, id: newId(), name: `Vers ${shortName(destination.label)}`, identity: newIdentity() };
  const ok = await useRoutesStore.getState().save(saved);
  if (ok) useToastStore.getState().push({ kind: 'success', message: `« ${saved.name} » enregistré.` });
  return ok;
}
