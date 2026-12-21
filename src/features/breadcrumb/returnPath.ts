import { computeTrackStats, trackLines } from '@/features/recording/stats';
import type { Track, TrackPoint } from '@/features/recording/types';
import type { Activity } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';
import { MIN_RETURN_M, trailLengthM, trailPoints, type Crumb } from './breadcrumb';

// Trace de retour : le chemin déjà parcouru, pris à l'envers, comme une trace enregistrée à suivre.
export function buildReturnTrack(points: LngLat[], activity: Activity, now: number): Track {
  const pts: TrackPoint[] = [...points].reverse().map(([lng, lat], i) => [lng, lat, null, now + i * 1000]);
  return {
    id: `retour-${now}`,
    name: 'Retour au départ',
    activity,
    points: pts,
    breaks: [],
    stats: computeTrackStats(pts, []),
    startedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

export interface ReturnSource {
  points: LngLat[];
  lengthM: number;
  // Vient de l'enregistrement en cours (à terminer avant de guider).
  recording: boolean;
}

interface Recorded {
  points: TrackPoint[];
  breaks: number[];
  active: boolean;
  distanceM: number;
}

// Chemin dont on peut revenir : l'enregistrement en cours s'il y en a un, sinon le fil d'Ariane des dernières heures.
export function sourceFrom(recorded: Recorded, trail: Crumb[]): ReturnSource | null {
  const fromRecording = recorded.active && recorded.points.length >= 2;
  const points = fromRecording ? trackLines(recorded.points, recorded.breaks).flat() : trailPoints(trail);
  const lengthM = fromRecording ? recorded.distanceM : trailLengthM(trail);
  return lengthM >= MIN_RETURN_M && points.length >= 2 ? { points, lengthM, recording: fromRecording } : null;
}
