import { create } from 'zustand';
import { storageKey } from '@/features/account/namespace';
import { useGpsStore } from '@/features/gps/gpsStore';
import { appendCrumb, thin, trailLengthM, type Crumb } from './breadcrumb';

interface BreadcrumbState {
  trail: Crumb[];
  lengthM: number;
  clear: () => void;
}

const SAVE_EVERY_MS = 20_000;

function readSaved(): Crumb[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey('breadcrumb')) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    const ok = raw.filter((c): c is Crumb => Array.isArray(c) && c.length === 3 && c.every((v) => typeof v === 'number' && Number.isFinite(v)));
    return thin(ok);
  } catch {
    return [];
  }
}

const initial = readSaved();

// Fil d'Ariane : les positions GPS des dernières heures, gardées sur l'appareil pour pouvoir revenir sur ses pas, même sans enregistrement.
export const useBreadcrumbStore = create<BreadcrumbState>()((set) => ({
  trail: initial,
  lengthM: trailLengthM(initial),
  clear: () => set({ trail: [], lengthM: 0 }),
}));

let booted = false;

export function bootBreadcrumb(): void {
  if (booted) return;
  booted = true;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const save = () => {
    timer = undefined;
    if (!dirty) return;
    dirty = false;
    try {
      const { trail } = useBreadcrumbStore.getState();
      if (trail.length === 0) localStorage.removeItem(storageKey('breadcrumb'));
      else localStorage.setItem(storageKey('breadcrumb'), JSON.stringify(trail.map(([lng, lat, t]) => [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6, t])));
    } catch {
      /* stockage plein ou indisponible : le fil reste en mémoire */
    }
  };
  const schedule = () => {
    dirty = true;
    timer ??= setTimeout(save, SAVE_EVERY_MS);
  };

  useGpsStore.subscribe((s, prev) => {
    if (!s.fix || s.fix === prev.fix) return;
    const next = appendCrumb(useBreadcrumbStore.getState().trail, s.fix);
    if (next) {
      useBreadcrumbStore.setState({ trail: next, lengthM: trailLengthM(next) });
      schedule();
    }
  });
  useBreadcrumbStore.subscribe((s, prev) => {
    if (s.trail !== prev.trail && s.trail.length === 0) schedule();
  });
  window.addEventListener('pagehide', save);
}
