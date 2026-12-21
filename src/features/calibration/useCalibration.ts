import { useEffect, useMemo } from 'react';
import { useTracksStore } from '@/features/recording/tracksStore';
import type { Activity } from '@/features/routes/types';
import { durationFactor, durationSamples, shiftFor, type DurationFactor } from './calibration';
import { useCalibrationStore } from './calibrationStore';

export function useRatingShift(activity: Activity | undefined): number {
  const feedback = useCalibrationStore((s) => s.feedback);
  return useMemo(() => (activity ? shiftFor(feedback, activity).shift : 0), [feedback, activity]);
}

// Facteur à appliquer aux durées estimées d'un véhicule, d'après les traces enregistrées.
export function useDurationFactor(activity: Activity): DurationFactor {
  const tracks = useTracksStore((s) => s.tracks);
  const loaded = useTracksStore((s) => s.loaded);
  useEffect(() => {
    if (!loaded) void useTracksStore.getState().load();
  }, [loaded]);
  return useMemo(() => durationFactor(durationSamples(tracks, activity)), [tracks, activity]);
}
