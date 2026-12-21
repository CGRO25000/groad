import type { LngLat } from '@/lib/geo';

export interface Planar {
  e: number;
  n: number;
}

// --- Suisse : MN95 / CH1903+ (formules approchées de swisstopo, précision d'environ 1 m) -----------------------------

export function toLv95([lng, lat]: LngLat): Planar {
  const p = (lat * 3600 - 169028.66) / 10000;
  const l = (lng * 3600 - 26782.5) / 10000;
  return {
    e: 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3,
    n: 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3,
  };
}

export function fromLv95({ e, n }: Planar): LngLat {
  const y = (e - 2600000) / 1e6;
  const x = (n - 1200000) / 1e6;
  const l = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3;
  const p = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.014 * x ** 3;
  return [(l * 100) / 36, (p * 100) / 36];
}

// Ancien système (MN03) : même repère décalé de 2 000 000 m en est et 1 000 000 m en nord.
export const lv03ToLv95 = ({ e, n }: Planar): Planar => ({ e: e + 2_000_000, n: n + 1_000_000 });

// Emprise où les coordonnées suisses ont un sens (Suisse et Liechtenstein, avec une marge).
export const inSwitzerland = ([lng, lat]: LngLat): boolean => lat >= 45.7 && lat <= 47.9 && lng >= 5.8 && lng <= 10.6;

// --- France métropolitaine : RGF93 / Lambert-93 (EPSG:2154) --------------------------------------------------------

const A = 6378137;
const F = 1 / 298.257222101;
const E2 = F * (2 - F);
const E = Math.sqrt(E2);
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

const PHI0 = rad(46.5);
const LAMBDA0 = rad(3);
const PHI1 = rad(44);
const PHI2 = rad(49);
const E0 = 700000;
const N0 = 6600000;

const m = (phi: number) => Math.cos(phi) / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
const t = (phi: number) => Math.tan(Math.PI / 4 - phi / 2) / ((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi))) ** (E / 2);

const N_CONE = (Math.log(m(PHI1)) - Math.log(m(PHI2))) / (Math.log(t(PHI1)) - Math.log(t(PHI2)));
const F_CONE = m(PHI1) / (N_CONE * t(PHI1) ** N_CONE);
const RHO0 = A * F_CONE * t(PHI0) ** N_CONE;

export function toLambert93([lng, lat]: LngLat): Planar {
  const rho = A * F_CONE * t(rad(lat)) ** N_CONE;
  const theta = N_CONE * (rad(lng) - LAMBDA0);
  return { e: E0 + rho * Math.sin(theta), n: N0 + RHO0 - rho * Math.cos(theta) };
}

export function fromLambert93({ e, n }: Planar): LngLat {
  const dx = e - E0;
  const dy = RHO0 - (n - N0);
  const rho = Math.sqrt(dx * dx + dy * dy);
  const tPrime = (rho / (A * F_CONE)) ** (1 / N_CONE);
  const theta = Math.atan2(dx, dy);
  let phi = Math.PI / 2 - 2 * Math.atan(tPrime);
  for (let i = 0; i < 8; i++) {
    phi = Math.PI / 2 - 2 * Math.atan(tPrime * ((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi))) ** (E / 2));
  }
  return [deg(LAMBDA0 + theta / N_CONE), deg(phi)];
}

// Emprise de la France métropolitaine et de la Corse, avec une marge.
export const inFrance = ([lng, lat]: LngLat): boolean => lat >= 41 && lat <= 51.5 && lng >= -5.6 && lng <= 10;

// --- Mise en forme ------------------------------------------------------------------------------------------------------

const groupDigits = (value: number, separator: string): string => Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, separator);

export const formatLv95 = ({ e, n }: Planar): string => `${groupDigits(e, "'")} / ${groupDigits(n, "'")}`;
export const formatLambert93 = ({ e, n }: Planar): string => `${groupDigits(e, '\u202f')} / ${groupDigits(n, '\u202f')}`;

export const formatDecimal = ([lng, lat]: LngLat): string => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

function dms(value: number, positive: string, negative: string): string {
  const abs = Math.abs(value);
  let d = Math.floor(abs);
  let min = Math.floor((abs - d) * 60);
  let s = Math.round(((abs - d) * 60 - min) * 60 * 10) / 10;
  if (s >= 60) {
    s = 0;
    min += 1;
  }
  if (min >= 60) {
    min = 0;
    d += 1;
  }
  return `${d}°${String(min).padStart(2, '0')}′${s.toFixed(1).padStart(4, '0')}″${value >= 0 ? positive : negative}`;
}

export const formatDms = ([lng, lat]: LngLat): string => `${dms(lat, 'N', 'S')} ${dms(lng, 'E', 'O')}`;
