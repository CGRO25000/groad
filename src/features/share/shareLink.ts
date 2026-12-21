import { simplifyIndexes } from '@/features/navigation/path';
import { ACTIVITIES, type Activity } from '@/features/routes/types';
import type { LngLat } from '@/lib/geo';

// Lien de partage : le tracé simplifié est dans le fragment (#r1=…), qui n'est jamais envoyé au serveur d'hébergement.
export const SHARE_PARAM = 'r1';
const VERSION = 1;
export const SCALE = 1e5; // environ 1 m

// Tailles maximales du fragment : un lien reste utilisable dans un SMS ou une messagerie, un QR code reste lisible à l'écran.
export const LINK_MAX_CHARS = 1800;
export const QR_MAX_CHARS = 600;
const MAX_DECODE_CHARS = 12_000;
const MAX_DECODE_POINTS = 4000;
export const MAX_NAME_BYTES = 120;

export class ShareError extends Error {}

export interface SharedRoute {
  name: string;
  activity: Activity;
  coords: LngLat[];
}

// ---------------------------------------------------------------------------------------------------------------------

export function writeVarint(out: number[], value: number): void {
  let v = value;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
}

export const zigzag = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
export const unzigzag = (n: number) => (n % 2 === 0 ? n / 2 : -(n + 1) / 2);

export function base64url(bytes: number[]): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function fromBase64url(text: string): Uint8Array {
  const padded = text.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function clipName(name: string): number[] {
  const encoder = new TextEncoder();
  let text = name.trim().slice(0, 60);
  let bytes = encoder.encode(text);
  while (bytes.length > MAX_NAME_BYTES) {
    text = text.slice(0, -1);
    bytes = encoder.encode(text);
  }
  return Array.from(bytes);
}

export function encodeShared(route: SharedRoute): string {
  const out: number[] = [VERSION, Math.max(0, ACTIVITIES.indexOf(route.activity))];
  const name = clipName(route.name);
  writeVarint(out, name.length);
  out.push(...name);
  writeVarint(out, route.coords.length);
  let prevLng = 0;
  let prevLat = 0;
  for (const [lng, lat] of route.coords) {
    const x = Math.round(lng * SCALE);
    const y = Math.round(lat * SCALE);
    writeVarint(out, zigzag(x - prevLng));
    writeVarint(out, zigzag(y - prevLat));
    prevLng = x;
    prevLat = y;
  }
  return base64url(out);
}

export function decodeShared(payload: string): SharedRoute {
  if (payload.length > MAX_DECODE_CHARS || !/^[A-Za-z0-9_-]+$/.test(payload)) throw new ShareError('Lien invalide.');
  let bytes: Uint8Array;
  try {
    bytes = fromBase64url(payload);
  } catch {
    throw new ShareError('Lien invalide.');
  }
  let pos = 0;
  const byte = () => {
    if (pos >= bytes.length) throw new ShareError('Lien tronqué : il a peut-être été coupé par la messagerie.');
    return bytes[pos++];
  };
  const varint = () => {
    let value = 0;
    let factor = 1;
    for (let i = 0; i < 6; i++) {
      const b = byte();
      value += (b & 0x7f) * factor;
      if (b < 0x80) return value;
      factor *= 128;
    }
    throw new ShareError('Lien invalide.');
  };

  if (byte() !== VERSION) throw new ShareError('Lien créé par une version plus récente de l’application.');
  const activity = ACTIVITIES[byte()];
  if (!activity) throw new ShareError('Lien invalide.');
  const nameLength = varint();
  if (nameLength > MAX_NAME_BYTES) throw new ShareError('Lien invalide.');
  const nameBytes = bytes.slice(pos, pos + nameLength);
  if (nameBytes.length !== nameLength) throw new ShareError('Lien tronqué : il a peut-être été coupé par la messagerie.');
  pos += nameLength;
  const name = new TextDecoder().decode(nameBytes).replace(/[\u0000-\u001f\u007f]/g, '').trim() || 'Parcours reçu';

  const count = varint();
  if (count < 2 || count > MAX_DECODE_POINTS) throw new ShareError('Lien invalide.');
  const coords: LngLat[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < count; i++) {
    x += unzigzag(varint());
    y += unzigzag(varint());
    const lng = x / SCALE;
    const lat = y / SCALE;
    if (!(lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90)) throw new ShareError('Lien invalide.');
    coords.push([lng, lat]);
  }
  if (pos !== bytes.length) throw new ShareError('Lien invalide.');
  return { name, activity, coords };
}

export interface FittedShare {
  payload: string;
  points: number;
  // Écart maximal (m) toléré entre le tracé d'origine et sa version simplifiée.
  toleranceM: number;
}

// Simplifie le tracé (Douglas-Peucker) en doublant la tolérance jusqu'à tenir dans la taille demandée.
export function fitShared(route: SharedRoute, maxChars: number): FittedShare {
  let toleranceM = 5;
  for (;;) {
    const keep = simplifyIndexes(route.coords, toleranceM);
    const payload = encodeShared({ ...route, coords: keep.map((i) => route.coords[i]) });
    if (payload.length <= maxChars || keep.length <= 2) return { payload, points: keep.length, toleranceM };
    toleranceM = Math.round(toleranceM * 1.5);
  }
}

export const shareUrl = (base: string, payload: string): string => `${base}#${SHARE_PARAM}=${payload}`;

export function payloadOfHash(hash: string): string | null {
  const match = new RegExp(`^#${SHARE_PARAM}=([A-Za-z0-9_-]+)$`).exec(hash);
  return match ? match[1] : null;
}

// Fragment (#r1=…) d'un texte lu dans un QR code : une adresse complète ou le fragment seul. Jamais ouvert : seul le tracé est lu.
export function hashOfScannedText(text: string): string | null {
  const value = text.trim();
  if (value.length > MAX_DECODE_CHARS + 200) return null;
  let hash = value;
  if (!value.startsWith('#')) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      hash = url.hash;
    } catch {
      return null;
    }
  }
  return payloadOfHash(hash) ? hash : null;
}
