import type { BodyKind } from '../catalog';
import type { PartId } from '../manual/types';

// Cotes des véhicules 3D, en mètres : x vers l'avant, y vers le haut, z vers le côté visible par défaut.
// Les modèles sont construits avec ces mêmes cotes : un repère tombe donc sur la bonne pièce, au niveau de précision d'un modèle stylisé.

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];
export type Hotspots = Partial<Record<PartId, Vec3>>;

export type MotoKind = 'enduro' | 'trail' | 'route';
export type QuadKind = 'quad' | 'quadsport';
export type CarKind = 'suv' | 'pickup' | 'car' | 'van';

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------------------------------------------------------------- Motos
export const MOTO_FRONT_AXLE_X = 0.74;
export const MOTO_REAR_AXLE_X = -0.72;

const MOTO_BASE = {
  enduro: { rf: 0.35, rr: 0.34, seatY: 0.95, rakeDeg: 27, forkLen: 0.66, crankY: 0.33, pivotY: 0.44 },
  trail: { rf: 0.36, rr: 0.345, seatY: 0.88, rakeDeg: 28, forkLen: 0.64, crankY: 0.31, pivotY: 0.43 },
  route: { rf: 0.31, rr: 0.32, seatY: 0.8, rakeDeg: 25, forkLen: 0.58, crankY: 0.28, pivotY: 0.4 },
} as const;

export interface MotoLayout {
  kind: MotoKind;
  rf: number;
  rr: number;
  seatY: number;
  fx: number;
  rx: number;
  rake: number;
  fork: { axle: Vec3; top: Vec3; dir: Vec2; len: number };
  // Centre du guidon.
  bar: Vec3;
  crank: Vec3;
  cylinder: { base: Vec3; top: Vec3; dir: Vec2 };
  // Centre de la culasse.
  head: Vec3;
  // Axe du bras oscillant.
  pivot: Vec3;
  shock: { top: Vec3; bottom: Vec3 };
  // Pignon de sortie de boîte, côté visible.
  sprocketF: Vec3;
  caliperF: Vec3;
  spots: Hotspots;
}

// Point de la fourche à la distance t de l'axe de roue.
export function forkPoint(l: MotoLayout, t: number, z = 0): Vec3 {
  return [l.fork.axle[0] + l.fork.dir[0] * t, l.fork.axle[1] + l.fork.dir[1] * t, z];
}

export function motoLayout(kind: MotoKind): MotoLayout {
  const b = MOTO_BASE[kind];
  const rake = (b.rakeDeg * Math.PI) / 180;
  const fx = MOTO_FRONT_AXLE_X;
  const rx = MOTO_REAR_AXLE_X;
  const dir: Vec2 = [-Math.sin(rake), Math.cos(rake)];
  const axle: Vec3 = [fx, b.rf, 0];
  const top: Vec3 = [fx + dir[0] * b.forkLen, b.rf + dir[1] * b.forkLen, 0];
  const bar: Vec3 = [top[0] + dir[0] * 0.1 + 0.035, top[1] + dir[1] * 0.1, 0];
  const crank: Vec3 = [0.02, b.crankY, 0];
  const cylDir: Vec2 = [0.309, 0.951];
  const cylBase: Vec3 = [crank[0] + 0.04, crank[1] + 0.1, 0];
  const cylTop: Vec3 = [cylBase[0] + cylDir[0] * 0.3, cylBase[1] + cylDir[1] * 0.3, 0];
  const head: Vec3 = [cylTop[0] + cylDir[0] * 0.04, cylTop[1] + cylDir[1] * 0.04, 0];
  const cylMid = lerp3(cylBase, cylTop, 0.5);
  const pivot: Vec3 = [-0.3, b.pivotY, 0];
  const shock = { top: [-0.2, b.seatY - 0.1, 0] as Vec3, bottom: [-0.3, b.pivotY - 0.03, 0] as Vec3 };
  const sprocketF: Vec3 = [-0.17, b.crankY + 0.07, 0.15];
  const caliperF: Vec3 = [fx - 0.12, b.rf - 0.08, 0.075];
  const layout: MotoLayout = { kind, rf: b.rf, rr: b.rr, seatY: b.seatY, fx, rx, rake, fork: { axle, top, dir, len: b.forkLen }, bar, crank, cylinder: { base: cylBase, top: cylTop, dir: cylDir }, head, pivot, shock, sprocketF, caliperF, spots: {} };
  const forkMid = forkPoint(layout, b.forkLen * 0.55, 0.1);
  const stemSpot = forkPoint(layout, b.forkLen - 0.08, 0.07);
  const chainMid = lerp3([sprocketF[0], sprocketF[1] + 0.045, 0.15], [rx, b.rr + 0.095, 0.15], 0.5);
  layout.spots = {
    'engine-oil': [crank[0], b.crankY - 0.12, 0.15],
    'air-filter': [-0.22, b.seatY - 0.13, 0.13],
    'spark-plug': [head[0] + 0.03, head[1] + 0.02, 0.1],
    valves: [head[0], head[1] - 0.04, 0.13],
    piston: [cylMid[0], cylMid[1], 0.12],
    coolant: [0.33, b.seatY - 0.17, 0.15],
    exhaust: [-0.52, b.seatY - 0.27, 0.2],
    battery: [-0.12, b.seatY - 0.3, 0],
    throttle: [bar[0], bar[1] + 0.01, 0.36],
    clutch: [crank[0] - 0.06, b.crankY + 0.02, 0.15],
    'brake-fluid': [bar[0] + 0.02, bar[1] + 0.03, 0.2],
    chain: chainMid,
    sprockets: [rx + 0.03, b.rr + 0.09, 0.15],
    'brake-front': caliperF,
    'brake-rear': [rx - 0.02, b.rr - 0.14, -0.09],
    fork: forkMid,
    shock: [(shock.top[0] + shock.bottom[0]) / 2, (shock.top[1] + shock.bottom[1]) / 2, 0.04],
    linkage: [-0.22, b.pivotY - 0.15, 0.04],
    steering: stemSpot,
    'wheel-front': [fx + 0.71 * b.rf, 1.71 * b.rf, 0.08],
    'wheel-rear': [rx - 0.71 * b.rr, 1.71 * b.rr, 0.08],
    frame: [-0.5, b.seatY - 0.1, 0.09],
  };
  return layout;
}

// ---------------------------------------------------------------- Quads
export interface QuadLayout {
  kind: QuadKind;
  // Rayon des pneus et largeur de bande.
  r: number;
  tireW: number;
  // Essieux avant et arrière : position le long du véhicule et écart de chaque roue à l'axe.
  xF: number;
  xR: number;
  zF: number;
  zR: number;
  seatY: number;
  // Centre du guidon et pied de la colonne de direction.
  bar: Vec3;
  stem: Vec3;
  engine: Vec3;
  spots: Hotspots;
}

const QUAD_BASE = {
  quad: { r: 0.3, tireW: 0.21, xF: 0.64, xR: -0.62, zF: 0.5, zR: 0.5, seatY: 0.86, barY: 1.04 },
  quadsport: { r: 0.265, tireW: 0.19, xF: 0.6, xR: -0.58, zF: 0.52, zR: 0.49, seatY: 0.82, barY: 1 },
} as const;

export function quadLayout(kind: QuadKind): QuadLayout {
  const b = QUAD_BASE[kind];
  const stem: Vec3 = [0.34, 0.5, 0];
  const bar: Vec3 = [0.3, b.barY, 0];
  const engine: Vec3 = [-0.02, 0.42, 0];
  const spots: Hotspots = {
    'engine-oil': [engine[0], 0.27, 0.19],
    'air-filter': [-0.3, b.seatY - 0.08, 0.2],
    'spark-plug': [0.15, 0.78, 0.1],
    valves: [0.13, 0.73, 0.14],
    coolant: [0.5, 0.6, 0.12],
    exhaust: [-0.48, 0.45, 0.3],
    battery: [-0.05, b.seatY - 0.2, -0.12],
    throttle: [bar[0], bar[1] + 0.01, 0.36],
    'brake-fluid': [bar[0] + 0.02, bar[1] + 0.03, 0.2],
    'brake-front': [b.xF, b.r, b.zF + b.tireW / 2 + 0.02],
    'brake-rear': [b.xR, b.r, b.zR + b.tireW / 2 + 0.02],
    shock: [b.xF - 0.06, 0.52, b.zF - 0.2],
    arms: [b.xF + 0.09, 0.27, b.zF * 0.55],
    steering: [stem[0], 0.78, 0.05],
    'wheel-front': [b.xF + 0.71 * b.r, 1.71 * b.r, b.zF + b.tireW / 2],
    'wheel-rear': [b.xR - 0.71 * b.r, 1.71 * b.r, b.zR + b.tireW / 2],
    frame: [-0.15, 0.62, 0.2],
  };
  if (kind === 'quad') {
    spots.cvt = [engine[0], 0.45, 0.2];
    spots['diff-front'] = [b.xF, 0.3, 0];
    spots['diff-rear'] = [b.xR, 0.3, 0];
    spots.driveshaft = [b.xF, 0.3, b.zF * 0.5];
  } else {
    spots.chain = [-0.38, 0.32, 0.22];
    spots.sprockets = [b.xR, b.r, 0.2];
  }
  return { kind, r: b.r, tireW: b.tireW, xF: b.xF, xR: b.xR, zF: b.zF, zR: b.zR, seatY: b.seatY, bar, stem, engine, spots };
}

// ---------------------------------------------------------------- 4x4, voitures, utilitaires
export interface CarSpec {
  length: number;
  height: number;
  width: number;
  wheelR: number;
  // Position des essieux le long de la caisse (0 : arrière, 1 : avant).
  uRear: number;
  uFront: number;
  // Profil de la caisse, vu de côté : [position le long de la caisse, hauteur en fraction de la hauteur totale].
  profile: readonly (readonly [number, number])[];
  // Vitrage, même repère.
  glass: readonly (readonly [number, number])[];
}

const CAR_SPECS: Record<CarKind, CarSpec> = {
  car: {
    length: 4.2,
    height: 1.45,
    width: 1.8,
    wheelR: 0.31,
    uRear: 0.21,
    uFront: 0.79,
    profile: [[0, 0.22], [0, 0.52], [0.06, 0.6], [0.14, 0.64], [0.3, 1], [0.6, 1], [0.78, 0.66], [0.96, 0.58], [1, 0.48], [1, 0.22]],
    glass: [[0.15, 0.66], [0.31, 0.97], [0.59, 0.97], [0.75, 0.67]],
  },
  suv: {
    length: 4.4,
    height: 1.8,
    width: 1.85,
    wheelR: 0.37,
    uRear: 0.2,
    uFront: 0.8,
    profile: [[0, 0.2], [0, 0.62], [0.03, 0.68], [0.08, 1], [0.6, 1], [0.74, 0.72], [0.97, 0.64], [1, 0.54], [1, 0.2]],
    glass: [[0.1, 0.7], [0.11, 0.97], [0.58, 0.97], [0.71, 0.72]],
  },
  pickup: {
    length: 5.3,
    height: 1.85,
    width: 1.9,
    wheelR: 0.38,
    uRear: 0.16,
    uFront: 0.8,
    profile: [[0, 0.2], [0, 0.6], [0.4, 0.6], [0.42, 0.64], [0.46, 1], [0.7, 1], [0.8, 0.7], [0.97, 0.64], [1, 0.54], [1, 0.2]],
    glass: [[0.47, 0.7], [0.48, 0.97], [0.69, 0.97], [0.78, 0.71]],
  },
  van: {
    length: 5.4,
    height: 2.4,
    width: 2,
    wheelR: 0.33,
    uRear: 0.18,
    uFront: 0.8,
    profile: [[0, 0.14], [0, 0.92], [0.03, 1], [0.78, 1], [0.9, 0.7], [0.98, 0.58], [1, 0.46], [1, 0.14]],
    glass: [[0.66, 0.72], [0.66, 0.95], [0.76, 0.95], [0.87, 0.74]],
  },
};

export const carSpec = (kind: CarKind): CarSpec => CAR_SPECS[kind];

function carHotspots(kind: CarKind): Hotspots {
  const s = carSpec(kind);
  const { length: L, height: H, width: W, wheelR: r } = s;
  const x = (u: number) => (u - 0.5) * L;
  const xFront = x(s.uFront);
  const xRear = x(s.uRear);
  const side = W / 2 - 0.05;
  // Compartiment moteur : repères posés sur le capot, de gauche à droite et d'arrière en avant.
  const hood = (u: number, z: number): Vec3 => [x(u), H * (kind === 'van' ? 0.66 : kind === 'car' ? 0.62 : 0.68), z * W];
  return {
    'brake-fluid': hood(0.83, -0.3),
    battery: hood(0.83, 0.3),
    'air-filter': hood(0.89, 0.28),
    'engine-oil': hood(0.89, 0),
    'spark-plug': hood(0.89, -0.28),
    'timing-belt': hood(0.94, 0.14),
    coolant: [x(0.995), H * 0.45, 0],
    'cabin-filter': [x(0.76), H * 0.74, 0.16 * W],
    wipers: [x(0.72), H * 0.85, -0.18 * W],
    'fuel-filter': [x(0.42), H * 0.19, 0.25 * W],
    gearbox: [x(0.66), H * 0.2, 0],
    transfer: [x(0.56), H * 0.2, 0],
    driveshaft: [x(0.4), H * 0.2, 0],
    'diff-front': [xFront, r * 0.9, 0],
    'diff-rear': [xRear, r * 0.9, 0],
    'brake-front': [xFront, r, side],
    'brake-rear': [xRear, r, side],
    'wheel-front': [xFront + 0.71 * r, 1.71 * r, side],
    'wheel-rear': [xRear - 0.71 * r, 1.71 * r, side],
    shock: [xRear, 2 * r + 0.08, side - 0.3],
  };
}

// ---------------------------------------------------------------- VTT
export const MTB_WHEEL_R = 0.37;
export const MTB_FRONT_AXLE: Vec3 = [0.62, MTB_WHEEL_R, 0];
export const MTB_REAR_AXLE: Vec3 = [-0.6, MTB_WHEEL_R, 0];

const MTB_HOTSPOTS: Hotspots = {
  'wheel-front': [0.88, 0.63, 0.05],
  'wheel-rear': [-0.86, 0.63, 0.05],
  fork: [0.56, 0.52, 0.06],
  steering: [0.47, 0.82, 0],
  'brake-front': [0.62, 0.25, 0.08],
  'brake-rear': [-0.6, 0.25, 0.08],
  'brake-fluid': [0.44, 0.9, 0.22],
  chain: [-0.3, 0.3, 0.07],
  sprockets: [-0.6, 0.42, 0.08],
  'bottom-bracket': [0, 0.3, 0.1],
  seatpost: [-0.22, 0.78, 0.03],
  shock: [-0.03, 0.56, 0.05],
  frame: [0.2, 0.8, 0],
};

export function hotspotsFor(kind: BodyKind): Hotspots {
  switch (kind) {
    case 'enduro':
    case 'trail':
    case 'route':
      return motoLayout(kind).spots;
    case 'quad':
    case 'quadsport':
      return quadLayout(kind).spots;
    case 'vtt':
      return MTB_HOTSPOTS;
    default:
      return carHotspots(kind);
  }
}
