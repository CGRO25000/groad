import { useEffect, useMemo, useState } from 'react';
import { fetchElevations } from '@/features/elevation/terrarium';
import type { LngLat } from '@/lib/geo';
import { chooseStepM, densify, pathLengthM } from './geometry';
import { buildSeries, type KnownProfile, type Series } from './profileSeries';
import { gainLoss } from './stats';

// Court délai : un tracé qui change coup sur coup (recalcul, autre destination) ne sollicite le réseau qu'une fois.
const FETCH_DELAY_MS = 300;
const MAX_CACHED = 6;

export type PathElevation =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; series: Series; ascentM: number; descentM: number };

interface Fetched {
  key: string;
  stepM: number;
  // null : altitudes indisponibles.
  ele: number[] | null;
}

// Les tuiles d'altitude déjà lues : rouvrir un panneau ne les relit pas.
const cache = new Map<string, Fetched>();

function remember(entry: Fetched) {
  cache.delete(entry.key);
  cache.set(entry.key, entry);
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
}

export function pathKey(coords: LngLat[]): string {
  const at = (i: number) => (coords[i] ? `${coords[i][0].toFixed(5)},${coords[i][1].toFixed(5)}` : '');
  return `${coords.length}|${at(0)}|${at(coords.length >> 1)}|${at(coords.length - 1)}`;
}

// Profil d'altitude d'un tracé : celui déjà relevé (`known`) s'il y en a un, sinon lu dans les tuiles d'altitude.
export function usePathElevation(coords: LngLat[], known?: KnownProfile | null): PathElevation {
  const key = useMemo(() => pathKey(coords), [coords]);
  const [fetched, setFetched] = useState<Fetched | null>(() => cache.get(key) ?? null);

  useEffect(() => {
    if (known || coords.length < 2) return;
    const cached = cache.get(key);
    if (cached) {
      setFetched(cached);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const stepM = chooseStepM(pathLengthM(coords));
      try {
        const ele = await fetchElevations(densify(coords, stepM).coords, controller.signal);
        const entry = { key, stepM, ele };
        remember(entry);
        setFetched(entry);
      } catch {
        if (!controller.signal.aborted) setFetched({ key, stepM, ele: null });
      }
    }, FETCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, known, coords]);

  return useMemo((): PathElevation => {
    const source = known ?? (fetched?.key === key ? fetched : null);
    if (!source) return { status: 'loading' };
    if (!source.ele) return { status: 'unavailable' };
    const series = buildSeries(coords, source.stepM, source.ele);
    if (!series) return { status: 'unavailable' };
    const { ascent, descent } = gainLoss(series.ele);
    return { status: 'ready', series, ascentM: ascent, descentM: descent };
  }, [known, fetched, key, coords]);
}
