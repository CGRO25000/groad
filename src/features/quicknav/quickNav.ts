import { busyReason } from '@/app/modes';
import { useUiStore } from '@/app/uiStore';
import { useToastStore } from '@/components/toastStore';
import { useDisplayStore } from '@/features/display/displayStore';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore, type Fix } from '@/features/gps/gpsStore';
import { newIdentity } from '@/features/identity/assign';
import { fitPoints } from '@/features/map/camera';
import { startNavigation } from '@/features/navigation/navController';
import { defaultActivity, defaultAvoid } from '@/features/routes/defaults';
import { newId, useRoutesStore } from '@/features/routes/routesStore';
import { fetchLeg, RoutingError, warmProfile } from '@/features/routing/brouter';
import { isOffline } from '@/features/offline/offlineMode';
import { addToSplit, emptySplit } from '@/features/routing/surfaces';
import type { RoutedLeg, SurfaceRun, SurfaceSplit } from '@/features/routing/types';
import type { Activity } from '@/features/routes/types';
import { hasAvoid, type Avoid } from '@/features/routing/avoid';
import type { ProfileSpec } from '@/features/routing/profiles';
import { routePath } from '@/features/routing/path';
import { isMotorized, profileSpec } from '@/features/routing/profiles';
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
  store.getState().open(defaultActivity(), defaultAvoid());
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

// Répartition par type de voie d'après les tronçons de surface (début en mètres, type) d'un calcul local.
function splitOfRuns(runs: SurfaceRun[], totalM: number): SurfaceSplit {
  const split = emptySplit();
  runs.forEach(([start, kind], i) => addToSplit(split, kind, Math.max(0, (runs[i + 1]?.[0] ?? totalM) - start)));
  return split;
}

async function localLeg(from: LngLat, to: LngLat, activity: Activity, signal: AbortSignal, avoid?: Avoid): Promise<RoutedLeg> {
  const { routeLocally } = await import('@/features/navigation/localRoute');
  const local = await routeLocally(from, to, activity, signal, avoid);
  return { ...local, split: splitOfRuns(local.surface, local.distanceM) };
}

// En ligne, le serveur d'itinéraire ; hors ligne, ou s'il ne répond pas, le calcul sur l'appareil d'après les cartes téléchargées (approximatif).
async function legFor(from: LngLat, to: LngLat, spec: ProfileSpec, routerUrl: string, signal: AbortSignal, activity: Activity, avoid?: Avoid): Promise<RoutedLeg> {
  if (isOffline()) {
    try {
      return await localLeg(from, to, activity, signal, avoid);
    } catch (error) {
      if (signal.aborted) throw error;
      throw new RoutingError('network', error instanceof Error ? error.message : "Impossible de calculer l'itinéraire hors ligne.");
    }
  }
  try {
    return await fetchLeg(from, to, spec, routerUrl, signal, activity);
  } catch (error) {
    if (signal.aborted || !(error instanceof RoutingError) || error.kind === 'no-route') throw error;
    // Serveur injoignable ou en panne : les cartes déjà téléchargées permettent encore un calcul approximatif.
    return localLeg(from, to, activity, signal, avoid).catch(() => {
      throw error;
    });
  }
}

// Calcule l'itinéraire de la position actuelle vers la destination choisie.
export async function computeQuickRoute(): Promise<void> {
  const state = store.getState();
  const { destination, activity, terrain } = state;
  // Les péages et autoroutes ne concernent que les véhicules à moteur.
  const avoid = isMotorized(activity) && hasAvoid(state.avoid) ? state.avoid : undefined;
  abort?.abort();
  const controller = new AbortController();
  abort = controller;
  const id = ++run;

  if (!destination || (!useSettingsStore.getState().routingConsent && !isOffline())) {
    state.patch({ status: 'idle', route: null, error: null });
    return;
  }

  state.patch({ status: 'locating', route: null, error: null });
  const spec = profileSpec(activity, terrain, 'medium', avoid);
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
    const leg = await legFor(from, destination.lngLat, spec, routerUrl, controller.signal, activity, avoid);
    if (id !== run) return;
    const route = buildQuickRoute({ from, to: destination.lngLat, label: destination.label, activity, terrain, avoid, leg, now: Date.now() });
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
