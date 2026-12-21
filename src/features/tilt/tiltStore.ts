import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import type { Attitude, Mounting } from './tilt';

export type TiltStatus = 'idle' | 'asking' | 'live' | 'denied' | 'unsupported';

interface TiltState {
  mounting: Mounting;
  // Valeurs lues sur sol plat (« mettre à zéro »), retranchées des mesures.
  offsetPitch: number;
  offsetRoll: number;
  open: boolean;
  status: TiltStatus;
  raw: Attitude | null;
  heading: number | null;
  setMounting: (mounting: Mounting) => void;
  calibrate: () => void;
  resetCalibration: () => void;
  setOpen: (open: boolean) => void;
  setStatus: (status: TiltStatus) => void;
  setLive: (raw: Attitude, heading: number | null) => void;
}

export const useTiltStore = create<TiltState>()(
  persist(
    (set, get) => ({
      mounting: 'upright',
      offsetPitch: 0,
      offsetRoll: 0,
      open: false,
      status: 'idle',
      raw: null,
      heading: null,
      setMounting: (mounting) => set({ mounting, offsetPitch: 0, offsetRoll: 0 }),
      calibrate: () => {
        const raw = get().raw;
        if (raw) set({ offsetPitch: raw.pitchDeg, offsetRoll: raw.rollDeg });
      },
      resetCalibration: () => set({ offsetPitch: 0, offsetRoll: 0 }),
      setOpen: (open) => set({ open, ...(open ? {} : { raw: null, heading: null, status: 'idle' as const }) }),
      setStatus: (status) => set({ status }),
      setLive: (raw, heading) => set((s) => ({ raw, heading: heading ?? s.heading, status: 'live' })),
    }),
    {
      name: storageKey('tilt'),
      version: 1,
      partialize: (s) => ({ mounting: s.mounting, offsetPitch: s.offsetPitch, offsetRoll: s.offsetRoll }),
    },
  ),
);

type PermissionApi = { requestPermission?: () => Promise<'granted' | 'denied'> };

// À appeler depuis le geste de l'utilisateur : iOS ne demande l'accès aux capteurs qu'à cette condition.
export async function openTilt(): Promise<void> {
  const store = useTiltStore.getState();
  store.setOpen(true);
  const api = (typeof DeviceOrientationEvent === 'undefined' ? undefined : DeviceOrientationEvent) as unknown as PermissionApi | undefined;
  if (typeof api?.requestPermission !== 'function') return;
  store.setStatus('asking');
  try {
    if ((await api.requestPermission()) !== 'granted') useTiltStore.getState().setStatus('denied');
  } catch {
    useTiltStore.getState().setStatus('denied');
  }
}
