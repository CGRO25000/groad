// Voies à éviter pour un véhicule à moteur : les péages (voies OSM toll=yes) et les autoroutes (motorway, motorroad).
// La vignette suisse n'est pas un péage au sens d'OSM : elle ne se contourne pas avec « péages », seules les autoroutes s'évitent.
// `curvy` (moto) va dans le même sens : privilégier les petites routes sinueuses aux grands axes rectilignes.

export interface Avoid {
  tolls?: boolean;
  motorways?: boolean;
  curvy?: boolean;
}

// Surcoût appliqué aux voies à éviter : élevé sans être interdit, pour qu'un trajet reste possible quand aucune autre voie n'existe.
export const AVOID_FACTOR = 30;

export const hasAvoid = (avoid: Avoid | null | undefined): boolean => avoid?.tolls === true || avoid?.motorways === true || avoid?.curvy === true;

// Seuls les réglages actifs sont gardés : {} signifie « rien à éviter », ce qui garde les clés et les fichiers d'avant inchangés.
export function normalizeAvoid(value: unknown): Avoid {
  if (typeof value !== 'object' || value === null) return {};
  const v = value as Record<string, unknown>;
  return { ...(v.tolls === true ? { tolls: true } : {}), ...(v.motorways === true ? { motorways: true } : {}), ...(v.curvy === true ? { curvy: true } : {}) };
}

// Suffixe de la clé de profil : deux réglages qui donnent le même calcul partagent leurs tronçons déjà calculés.
export const avoidKey = (avoid: Avoid | null | undefined): string => `${avoid?.tolls ? ':nt' : ''}${avoid?.motorways ? ':nm' : ''}${avoid?.curvy ? ':cv' : ''}`;

export function avoidSummary(avoid: Avoid | null | undefined): string | null {
  const parts = [avoid?.tolls ? 'sans péages' : null, avoid?.motorways ? 'sans autoroutes' : null, avoid?.curvy ? 'virages' : null].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}
