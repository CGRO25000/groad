// Inclinomètre et boussole à partir des capteurs d'orientation du téléphone (norme W3C DeviceOrientation : angles alpha, bêta, gamma en degrés).

export type Vec3 = [x: number, y: number, z: number];

// Comment le téléphone est fixé : debout, écran face au conducteur (support de guidon ou de tableau de bord), ou à plat, haut de l'écran vers l'avant.
export type Mounting = 'upright' | 'flat';

export interface Attitude {
  // Tangage : positif quand l'avant monte.
  pitchDeg: number;
  // Dévers : positif quand le côté droit descend.
  rollDeg: number;
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

// Direction du haut (verticale) dans le repère de l'appareil : x vers la droite de l'écran, y vers le haut de l'écran, z hors de l'écran.
export function upVector(betaDeg: number, gammaDeg: number): Vec3 {
  const b = rad(betaDeg);
  const g = rad(gammaDeg);
  return [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
}

// Les angles restent ceux de l'appareil tenu droit ; l'écran, lui, peut être tourné (paysage) : on ramène le vecteur au repère de l'écran.
export function toScreen([x, y, z]: Vec3, screenAngleDeg: number): Vec3 {
  const t = rad(screenAngleDeg);
  return [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t), z];
}

// Tangage et dévers du véhicule d'après la verticale vue depuis l'écran.
export function attitudeOf(up: Vec3, mounting: Mounting): Attitude {
  const [x, y, z] = up;
  // Debout, l'avant du véhicule est derrière le téléphone (-z) ; à plat, c'est le haut de l'écran (+y).
  const forward = mounting === 'upright' ? -z : y;
  return { pitchDeg: deg(Math.asin(clamp1(forward))), rollDeg: deg(Math.asin(clamp1(-x))) };
}

export function gradePercent(pitchDeg: number): number {
  return Math.tan(rad(pitchDeg)) * 100;
}

export interface Sample {
  alpha: number | null;
  beta: number;
  gamma: number;
  // Alpha est mesuré par rapport au nord (boussole), pas à une direction de départ quelconque.
  absolute: boolean;
  // iOS fournit directement un cap de boussole.
  compassHeading: number | null;
}

// Cap (degrés depuis le nord, sens horaire) de l'avant du véhicule ; null sans boussole.
export function headingOf(sample: Sample, mounting: Mounting, screenAngleDeg: number): number | null {
  if (sample.compassHeading !== null) return (sample.compassHeading + 360) % 360;
  if (!sample.absolute || sample.alpha === null) return null;
  const a = rad(sample.alpha);
  const b = rad(sample.beta);
  const g = rad(sample.gamma);
  // Colonnes de la matrice de rotation appareil -> terre (x : est, y : nord).
  const col1 = [Math.cos(a) * Math.cos(g) - Math.sin(a) * Math.sin(b) * Math.sin(g), Math.cos(g) * Math.sin(a) + Math.cos(a) * Math.sin(b) * Math.sin(g)];
  const col2 = [-Math.cos(b) * Math.sin(a), Math.cos(a) * Math.cos(b)];
  const col3 = [Math.cos(g) * Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.sin(g), Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.cos(g) * Math.sin(b)];
  let east: number;
  let north: number;
  if (mounting === 'upright') {
    east = -col3[0];
    north = -col3[1];
  } else {
    const t = rad(screenAngleDeg);
    east = Math.sin(t) * col1[0] + Math.cos(t) * col2[0];
    north = Math.sin(t) * col1[1] + Math.cos(t) * col2[1];
  }
  return (deg(Math.atan2(east, north)) + 360) % 360;
}

// Lissage exponentiel d'un vecteur (k proche de 1 = réactif) : plus stable que celui des angles, qui sautent à 360°.
export function smoothVector(previous: Vec3 | null, next: Vec3, k = 0.25): Vec3 {
  if (!previous) return next;
  const v: Vec3 = [previous[0] + (next[0] - previous[0]) * k, previous[1] + (next[1] - previous[1]) * k, previous[2] + (next[2] - previous[2]) * k];
  const n = Math.hypot(...v) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

export type TiltLevel = 'ok' | 'warn' | 'danger';

// Seuils indicatifs de prudence (dévers et pente en degrés).
export const ROLL_LIMITS = { warn: 20, danger: 30 } as const;
export const PITCH_LIMITS = { warn: 25, danger: 35 } as const;

export function levelOf(angleDeg: number, limits: { warn: number; danger: number }): TiltLevel {
  const a = Math.abs(angleDeg);
  return a >= limits.danger ? 'danger' : a >= limits.warn ? 'warn' : 'ok';
}

export const normalizeScreenAngle = (angle: number): 0 | 90 | 180 | 270 => ((((Math.round(angle / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
