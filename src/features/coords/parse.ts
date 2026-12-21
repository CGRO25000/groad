import type { LngLat } from '@/lib/geo';
import { decodePlusCode, looksLikePlusCode } from './plusCode';
import { fromLambert93, fromLv95, lv03ToLv95, type Planar } from './projections';

export type CoordSystem = 'wgs84' | 'lv95' | 'lv03' | 'lambert93' | 'pluscode';

export const SYSTEM_LABEL: Record<CoordSystem, string> = {
  wgs84: 'WGS84',
  lv95: 'Suisse MN95 (LV95)',
  lv03: 'Suisse MN03 (LV03)',
  lambert93: 'France Lambert-93',
  pluscode: 'Plus code',
};

export interface ParsedCoordinates {
  lngLat: LngLat;
  system: CoordSystem;
}

const MAX_LENGTH = 120;

const toNumber = (text: string): number => Number(text.replace(',', '.'));

// Fenêtres de valeurs plausibles de chaque système plan (est, nord), en mètres.
const WINDOWS: { system: 'lv95' | 'lv03' | 'lambert93'; e: [number, number]; n: [number, number] }[] = [
  { system: 'lv95', e: [2_480_000, 2_840_000], n: [1_070_000, 1_300_000] },
  { system: 'lv03', e: [480_000, 840_000], n: [70_000, 300_000] },
  { system: 'lambert93', e: [100_000, 1_300_000], n: [6_000_000, 7_200_000] },
];

const within = (v: number, [lo, hi]: [number, number]) => v >= lo && v <= hi;

function planar(a: number, b: number): ParsedCoordinates | null {
  for (const w of WINDOWS) {
    for (const [e, n] of [[a, b], [b, a]] as const) {
      if (!within(e, w.e) || !within(n, w.n)) continue;
      const p: Planar = { e, n };
      const lngLat = w.system === 'lv95' ? fromLv95(p) : w.system === 'lv03' ? fromLv95(lv03ToLv95(p)) : fromLambert93(p);
      return { lngLat, system: w.system };
    }
  }
  return null;
}

// Retire les séparateurs de milliers (apostrophe, espace) des nombres plans : « 2'600'000 », « 652 000 ». Un nombre décimal garde son espace.
const stripThousands = (text: string): string => text.replace(/(?<![.,]\d*)(\d)[’'\u202f\u00a0 ](?=\d{3}(?:\D|$))/g, '$1');

function wgs84(values: number[], letters: string[]): ParsedCoordinates | null {
  if (values.length !== 2) return null;
  let [a, b] = values;
  let [la, lb] = letters.map((l) => l.toUpperCase());
  // « E 7.43 N 46.95 » : la lettre dit quelle valeur est la latitude.
  if ((la === 'E' || la === 'W' || la === 'O') && (lb === 'N' || lb === 'S')) {
    [a, b] = [b, a];
    [la, lb] = [lb, la];
  }
  if (la === 'S') a = -Math.abs(a);
  if (lb === 'W' || lb === 'O') b = -Math.abs(b);
  // Sans lettre, la latitude vient en premier, sauf si cela est impossible.
  if (letters.length === 0 && Math.abs(a) > 90 && Math.abs(b) <= 90) [a, b] = [b, a];
  if (Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return { lngLat: [b, a], system: 'wgs84' };
}

const DMS = /(-?)(\d{1,3}(?:[.,]\d+)?)\s*[°º]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['′’]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["″”]|''|′′|’’))?)?/g;

function parseDms(text: string): ParsedCoordinates | null {
  const values = [...text.matchAll(DMS)].map((m) => {
    const sign = m[1] ? -1 : 1;
    return sign * (toNumber(m[2]) + (m[3] ? toNumber(m[3]) / 60 : 0) + (m[4] ? toNumber(m[4]) / 3600 : 0));
  });
  const letters = text.match(/[NSEWO]/gi) ?? [];
  return wgs84(values, letters.length === 2 ? letters : []);
}

// Reconnaît des coordonnées saisies à la main : WGS84 (décimales, degrés-minutes-secondes), Suisse LV95 ou LV03, France Lambert-93, plus code.
// `reference` (centre de la carte, position) complète un plus code court.
export function parseCoordinates(input: string, reference?: LngLat): ParsedCoordinates | null {
  const text = input.trim();
  if (text.length < 3 || text.length > MAX_LENGTH) return null;

  if (looksLikePlusCode(text)) {
    const lngLat = decodePlusCode(text, reference);
    return lngLat ? { lngLat, system: 'pluscode' } : null;
  }

  if (/[°º′″]/.test(text)) return parseDms(text);

  // Rien d'autre que des nombres, des lettres cardinales et des séparateurs : « 12 rue de la Gare » n'est pas une coordonnée.
  const cleaned = stripThousands(text);
  const letters = cleaned.match(/[NSEWO]/gi) ?? [];
  const rest = cleaned.replace(/[-+]?\d+(?:[.,]\d+)?/g, '').replace(/[NSEWO]/gi, '').replace(/[\s;/,:|]/g, '');
  if (rest !== '') return null;
  const tokens = cleaned.match(/[-+]?\d+(?:[.,]\d+)?/g) ?? [];
  if (tokens.length !== 2) return null;
  const [a, b] = tokens.map(toNumber);

  const asPlanar = letters.length === 0 ? planar(a, b) : null;
  if (asPlanar) return asPlanar;

  // Deux entiers courts sont plus probablement un numéro qu'une position : les degrés décimaux demandent une partie décimale.
  const decimals = tokens.every((t) => /[.,]\d/.test(t));
  if (letters.length === 0 && !decimals) return null;
  if (letters.length !== 0 && letters.length !== 2) return null;
  return wgs84([a, b], letters);
}
