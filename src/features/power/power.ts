import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';

// off : jamais · auto : quand la batterie passe sous le seuil sans être en charge · on : toujours.
export type SaverMode = 'off' | 'auto' | 'on';
export const SAVER_MODES: SaverMode[] = ['off', 'auto', 'on'];
// En dessous de ce niveau (0 à 1), le mode automatique s'active.
export const LOW_BATTERY = 0.2;

interface PowerState {
  mode: SaverMode;
  // Niveau de batterie (0 à 1) ; null si le navigateur ne le dit pas.
  level: number | null;
  charging: boolean;
  setMode: (mode: SaverMode) => void;
  setBattery: (level: number | null, charging: boolean) => void;
}

export const usePowerStore = create<PowerState>()(
  persist(
    (set) => ({
      mode: 'off',
      level: null,
      charging: false,
      setMode: (mode) => set({ mode }),
      setBattery: (level, charging) => set({ level, charging }),
    }),
    { name: storageKey('power'), version: 1, partialize: (s) => ({ mode: s.mode }) },
  ),
);

export function saverActive(mode: SaverMode, level: number | null, charging: boolean): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return level !== null && level <= LOW_BATTERY && !charging;
}

export const batterySaverActive = (): boolean => {
  const s = usePowerStore.getState();
  return saverActive(s.mode, s.level, s.charging);
};

export const useBatterySaver = (): boolean => usePowerStore((s) => saverActive(s.mode, s.level, s.charging));

interface BatteryManager extends EventTarget {
  level: number;
  charging: boolean;
}

// Suit la batterie (si le navigateur l'expose) et marque la page : le style retire alors animations et transitions.
export function bootPower(): () => void {
  let battery: BatteryManager | null = null;
  const read = () => battery && usePowerStore.getState().setBattery(battery.level, battery.charging);
  const mark = () => {
    document.documentElement.dataset.saver = batterySaverActive() ? 'on' : 'off';
  };
  const unsubscribe = usePowerStore.subscribe(mark);
  mark();
  let disposed = false;
  const getBattery = (navigator as Navigator & { getBattery?: () => Promise<BatteryManager> }).getBattery?.bind(navigator);
  void getBattery?.()
    .then((b) => {
      if (disposed) return;
      battery = b;
      read();
      b.addEventListener('levelchange', read);
      b.addEventListener('chargingchange', read);
    })
    .catch(() => {});
  return () => {
    disposed = true;
    unsubscribe();
    battery?.removeEventListener('levelchange', read);
    battery?.removeEventListener('chargingchange', read);
    delete document.documentElement.dataset.saver;
  };
}
