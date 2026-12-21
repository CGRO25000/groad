import { create } from 'zustand';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useViewStore } from '@/features/map/viewStore';
import { sunElevationDeg } from '@/features/weather/sun';
import { useSettingsStore } from './settingsStore';
import type { Theme } from './theme';

// Un peu sous l'horizon : le crépuscule civil laisse encore assez de lumière pour lire un écran clair.
export const NIGHT_ELEVATION_DEG = -4;
const CHECK_MS = 60_000;

export const isNightAt = (ms: number, lat: number, lng: number): boolean => sunElevationDeg(ms, lat, lng) < NIGHT_ELEVATION_DEG;

// Thème effectivement affiché : le thème choisi, ou « nuit » une fois le soleil couché si le réglage automatique est actif.
export function chooseTheme(theme: Theme, auto: boolean, night: boolean): Theme {
  return auto && night ? 'night' : theme;
}

const useNightStore = create<{ night: boolean }>()(() => ({ night: false }));

export const useDisplayTheme = (): Theme => {
  const theme = useSettingsStore((s) => s.theme);
  const auto = useSettingsStore((s) => s.themeAuto);
  const night = useNightStore((s) => s.night);
  return chooseTheme(theme, auto, night);
};

export const displayTheme = (): Theme => chooseTheme(useSettingsStore.getState().theme, useSettingsStore.getState().themeAuto, useNightStore.getState().night);

function refreshNight(): void {
  if (!useSettingsStore.getState().themeAuto) {
    if (useNightStore.getState().night) useNightStore.setState({ night: false });
    return;
  }
  const fix = useGpsStore.getState().fix;
  const [lng, lat] = fix ? [fix.lng, fix.lat] : useViewStore.getState().center;
  const night = isNightAt(Date.now(), lat, lng);
  if (night !== useNightStore.getState().night) useNightStore.setState({ night });
}

// Réévalue la nuit toutes les minutes, et quand le réglage, la position ou la zone vue changent.
export function watchNight(): () => void {
  refreshNight();
  const timer = setInterval(refreshNight, CHECK_MS);
  const unsubscribe = [useSettingsStore.subscribe(refreshNight), useGpsStore.subscribe(refreshNight), useViewStore.subscribe(refreshNight)];
  return () => {
    clearInterval(timer);
    unsubscribe.forEach((off) => off());
  };
}
