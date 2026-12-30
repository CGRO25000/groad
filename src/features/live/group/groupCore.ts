import { haversineM, type LngLat } from '@/lib/geo';
import type { LiveSnapshot } from '../liveCore';
import { memberName, type Member } from './groupStore';

export interface Rider {
  id: string;
  name: string;
  lngLat: LngLat | null;
  // Âge de la dernière position (ms) ; null s'il n'y en a pas encore.
  ageMs: number | null;
  speedMs: number | null;
  // Partage terminé, expiré ou inconnu.
  ended: boolean;
  // Distance à la position de l'utilisateur (m), si les deux sont connues.
  distanceM: number | null;
  // Heure de retour dépassée (ms de retard) ; null sinon.
  lateMs: number | null;
}

// État de chaque membre : l'âge de sa position se mesure à l'heure du serveur, puis au temps écoulé depuis la lecture.
export function ridersOf(members: Member[], snapshots: Record<string, LiveSnapshot | null>, me: LngLat | null, nowMs: number, fetchedAt: number, hasResult: boolean): Rider[] {
  return members.map((member, index) => {
    const snapshot = snapshots[member.id];
    const position = snapshot?.position ?? null;
    const lngLat: LngLat | null = position && !snapshot?.ended ? [position.lng, position.lat] : null;
    const serverNow = snapshot ? snapshot.now + (nowMs - fetchedAt) : null;
    const late = snapshot && serverNow !== null && snapshot.returnBy !== null && !snapshot.ended ? serverNow - snapshot.returnBy : null;
    return {
      id: member.id,
      name: memberName(member, snapshot, index),
      lngLat,
      ageMs: snapshot && snapshot.updatedAt !== null && serverNow !== null ? Math.max(0, serverNow - snapshot.updatedAt) : null,
      speedMs: position?.speed ?? null,
      ended: hasResult && (snapshot === null || snapshot?.ended === true),
      distanceM: lngLat && me ? haversineM(me, lngLat) : null,
      lateMs: late !== null && late > 0 ? late : null,
    };
  });
}

// Le membre le plus éloigné de l'utilisateur : le « dernier » du groupe quand on mène.
export function farthest(riders: Rider[]): Rider | null {
  let best: Rider | null = null;
  for (const rider of riders) if (rider.distanceM !== null && (best === null || rider.distanceM > (best.distanceM ?? 0))) best = rider;
  return best;
}

// Lien de la page de suivi pour tout le groupe (#a,b,c).
export const groupLink = (origin: string, base: string, ids: string[]): string => `${origin}${base}live.html#${ids.join(',')}`;
