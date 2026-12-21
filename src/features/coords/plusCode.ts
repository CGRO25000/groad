import type { LngLat } from '@/lib/geo';

// Open Location Code (« plus code »), 10 chiffres : une case d'environ 14 m de côté.
const ALPHABET = '23456789CFGHJMPQRVWX';
const SEPARATOR = '+';
const PAIRS = 5;
const PRECISION = 8000;
// Taille (degrés) de la case désignée par chacune des cinq paires de caractères.
const RESOLUTIONS = [20, 1, 0.05, 0.0025, 0.000125];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function encodePlusCode([lng, lat]: LngLat): string {
  let latVal = Math.floor(clamp(lat + 90, 0, 180 - 1e-6) * PRECISION + 1e-7);
  let lngVal = Math.floor(((((lng + 180) % 360) + 360) % 360) * PRECISION + 1e-7);
  const pairs: string[] = [];
  for (let i = 0; i < PAIRS; i++) {
    pairs.unshift(ALPHABET[latVal % 20] + ALPHABET[lngVal % 20]);
    latVal = Math.floor(latVal / 20);
    lngVal = Math.floor(lngVal / 20);
  }
  const code = pairs.join('');
  return `${code.slice(0, 8)}${SEPARATOR}${code.slice(8)}`;
}

const VALID = new RegExp(`^[${ALPHABET}]{2,8}\\${SEPARATOR}[${ALPHABET}]{0,3}$`, 'i');
const firstWord = (text: string): string => text.trim().split(/\s+/)[0] ?? '';

export const looksLikePlusCode = (text: string): boolean => VALID.test(firstWord(text));

function decodeFull(code: string): LngLat | null {
  const chars = code.replace(SEPARATOR, '');
  const pairs = Math.min(PAIRS, Math.floor(chars.length / 2));
  if (pairs === 0) return null;
  let lat = -90;
  let lng = -180;
  for (let i = 0; i < pairs; i++) {
    const a = ALPHABET.indexOf(chars[i * 2]);
    const b = ALPHABET.indexOf(chars[i * 2 + 1]);
    if (a < 0 || b < 0) return null;
    lat += a * RESOLUTIONS[i];
    lng += b * RESOLUTIONS[i];
  }
  const half = RESOLUTIONS[pairs - 1] / 2;
  return [lng + half, lat + half];
}

// Code complet, ou court (« 9G8F+6W ») : un code court se complète avec un point de référence proche, par exemple le centre de la carte.
export function decodePlusCode(input: string, reference?: LngLat): LngLat | null {
  const code = firstWord(input).toUpperCase();
  if (!VALID.test(code)) return null;
  const at = code.indexOf(SEPARATOR);
  if (at % 2 !== 0) return null;
  if (at === 8) return decodeFull(code);
  if (!reference) return null;

  const missing = 8 - at;
  const cell = 20 ** (2 - missing / 2);
  const found = decodeFull(encodePlusCode(reference).replace(SEPARATOR, '').slice(0, missing) + code);
  if (!found) return null;
  let [lng, lat] = found;
  const [refLng, refLat] = reference;
  if (lat > refLat + cell / 2 && lat - cell >= -90) lat -= cell;
  else if (lat < refLat - cell / 2 && lat + cell <= 90) lat += cell;
  if (lng > refLng + cell / 2) lng -= cell;
  else if (lng < refLng - cell / 2) lng += cell;
  return [lng, lat];
}
