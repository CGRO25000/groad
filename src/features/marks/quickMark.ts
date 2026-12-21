import { useToastStore } from '@/components/toastStore';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { newId } from '@/features/routes/routesStore';
import type { LngLat } from '@/lib/geo';
import type { Mark } from './marks';
import { useMarksStore } from './marksStore';

// Au-delà de cet âge, la dernière position GPS ne dit plus où l'on est.
const MAX_FIX_AGE_MS = 120_000;

export function placeMark(lngLat: LngLat, extra: Partial<Mark> = {}): string {
  const mark: Mark = { id: newId(), kind: 'spot', lngLat, at: Date.now(), ...extra };
  void useMarksStore.getState().add(mark);
  useMarksStore.getState().focus(mark.id);
  return mark.id;
}

// Un seul geste : le repère est posé à la position GPS actuelle, puis sa fiche s'ouvre pour le qualifier (type, note, photo).
export function markHere(): string | null {
  const gps = useGpsStore.getState();
  const fix = gps.fix;
  if (!fix || Date.now() - fix.timestamp > MAX_FIX_AGE_MS) {
    if (gps.status === 'off' || gps.status === 'denied' || gps.status === 'unavailable') startGps();
    useToastStore.getState().push({ id: 'mark-nofix', kind: 'info', message: 'Position GPS indisponible : attendez le signal, puis touchez « Marquer ici ».' });
    return null;
  }
  navigator.vibrate?.(60);
  return placeMark([fix.lng, fix.lat], { eleM: fix.altitude, accuracyM: fix.accuracy });
}
