import type { Fix, GpsIssue } from './gpsStore';

// Position et suivi en arrière-plan sous Android/iOS (application Capacitor) : le navigateur coupe la position dès que l'écran se verrouille,
// le plugin la garde grâce à un service au premier plan (notification permanente) pendant un enregistrement, une navigation ou un partage.

interface NativeLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number | null;
  bearing: number | null;
  speed: number | null;
  time: number | null;
}

interface NativeError {
  code?: string;
  message?: string;
}

interface WatcherOptions {
  backgroundMessage?: string;
  backgroundTitle?: string;
  requestPermissions?: boolean;
  stale?: boolean;
  distanceFilter?: number;
}

interface BackgroundGeolocationPlugin {
  addWatcher(options: WatcherOptions, callback: (location?: NativeLocation, error?: NativeError) => void): Promise<string>;
  removeWatcher(options: { id: string }): Promise<void>;
  openSettings(): Promise<void>;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function fixFromNative(location: NativeLocation, now = Date.now()): Fix | null {
  if (!finite(location.latitude) || !finite(location.longitude) || Math.abs(location.latitude) > 90 || Math.abs(location.longitude) > 180) return null;
  return {
    lng: location.longitude,
    lat: location.latitude,
    accuracy: finite(location.accuracy) ? location.accuracy : 0,
    altitude: finite(location.altitude) ? location.altitude : null,
    heading: finite(location.bearing) ? location.bearing : null,
    speed: finite(location.speed) ? location.speed : null,
    timestamp: finite(location.time) ? location.time : now,
  };
}

export interface NativeWatch {
  // Avec « background », la position continue écran verrouillé (le service affiche sa notification) ; sans, seulement au premier plan.
  setBackground(on: boolean): Promise<void>;
  stop(): Promise<void>;
}

export interface NativeHandlers {
  onFix: (fix: Fix) => void;
  onDenied: (reason: GpsIssue) => void;
  // Le plugin est absent ou refuse de démarrer.
  onFailure: () => void;
}

const BACKGROUND_TITLE = 'Groad';
const BACKGROUND_MESSAGE = 'Position utilisée pour la navigation, l’enregistrement ou le partage en cours.';

let pluginPromise: Promise<BackgroundGeolocationPlugin> | null = null;

function plugin(): Promise<BackgroundGeolocationPlugin> {
  return (pluginPromise ??= import('@capacitor/core').then(({ registerPlugin }) => registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation')));
}

export function createNativeWatch(handlers: NativeHandlers): NativeWatch {
  let watcherId: string | null = null;
  let background: boolean | null = null;
  let stopped = false;
  // Les changements s'enchaînent : un nouvel observateur n'est créé qu'une fois l'ancien retiré.
  let queue: Promise<void> = Promise.resolve();

  const apply = async (wanted: boolean): Promise<void> => {
    if (stopped || (watcherId !== null && background === wanted)) return;
    const bg = await plugin();
    if (watcherId !== null) {
      const previous = watcherId;
      watcherId = null;
      await bg.removeWatcher({ id: previous }).catch(() => {});
    }
    if (stopped) return;
    background = wanted;
    watcherId = await bg.addWatcher(
      { requestPermissions: true, stale: false, distanceFilter: 0, ...(wanted ? { backgroundTitle: BACKGROUND_TITLE, backgroundMessage: BACKGROUND_MESSAGE } : {}) },
      (location, error) => {
        if (error) {
          // Le plugin répond « Location services disabled. » quand la localisation de l'appareil est éteinte.
          if (error.code === 'NOT_AUTHORIZED') handlers.onDenied(/disabled/i.test(error.message ?? '') ? 'services' : 'permission');
          return;
        }
        const fix = location ? fixFromNative(location) : null;
        if (fix) handlers.onFix(fix);
      },
    );
    // Arrêté pendant l'ajout : l'observateur qui vient d'arriver est retiré aussitôt.
    if (stopped && watcherId !== null) {
      const id = watcherId;
      watcherId = null;
      await bg.removeWatcher({ id }).catch(() => {});
    }
  };

  const enqueue = (task: () => Promise<void>): Promise<void> => {
    queue = queue.then(task).catch(() => {
      if (!stopped) handlers.onFailure();
    });
    return queue;
  };

  return {
    setBackground: (on) => enqueue(() => apply(on)),
    stop: () => {
      stopped = true;
      return enqueue(async () => {
        if (watcherId === null) return;
        const id = watcherId;
        watcherId = null;
        await (await plugin()).removeWatcher({ id }).catch(() => {});
      });
    },
  };
}

// Ouvre les réglages de l'application (autorisation de position refusée).
export async function openNativeSettings(): Promise<void> {
  await (await plugin()).openSettings().catch(() => {});
}
