// Chiffrement de la synchronisation : tout se passe sur l'appareil. Le serveur ne reçoit que l'identifiant, une clé d'accès et des octets chiffrés ;
// la clé de chiffrement ne quitte jamais l'appareil.

const SALT = new TextEncoder().encode('groad-sync-v1');
const ITERATIONS = 600_000;
const ID_BYTES = 16;
const AUTH_BYTES = 32;
const KEY_BYTES = 32;
// Alphabet sans caractères ambigus (0/O, 1/I/L) : le code se recopie à la main d'un appareil à l'autre.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const GROUPS = 4;
const GROUP_LENGTH = 5;

export interface SyncSecrets {
  id: string;
  authKey: string;
  encKey: CryptoKey;
}

export interface Encrypted {
  iv: string;
  data: string;
}

export function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const toBase64Url = (bytes: Uint8Array): string => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Code de synchronisation tiré au hasard : 20 caractères sur 31 (près de 100 bits), groupés par cinq.
export function generateCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const groups: string[] = [];
  for (let g = 0; g < GROUPS; g++) {
    let group = '';
    while (group.length < GROUP_LENGTH) {
      // Rejet des octets hors d'un multiple de l'alphabet, pour un tirage sans biais.
      for (const byte of random(8)) if (byte < 248 && group.length < GROUP_LENGTH) group += ALPHABET[byte % ALPHABET.length];
    }
    groups.push(group);
  }
  return groups.join('-');
}

// Code saisi : majuscules, sans espaces ni tirets superflus ; null s'il n'a pas la forme d'un code généré.
export function normalizeCode(input: string): string | null {
  const letters = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (letters.length !== GROUPS * GROUP_LENGTH || [...letters].some((c) => !ALPHABET.includes(c))) return null;
  return letters.match(/.{5}/g)!.join('-');
}

// Identifiant, clé d'accès et clé de chiffrement, dérivés du code (PBKDF2 : quelques centaines de millisecondes, voulues).
export async function deriveSecrets(code: string, iterations = ITERATIONS): Promise<SyncSecrets> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: SALT, iterations }, base, (ID_BYTES + AUTH_BYTES + KEY_BYTES) * 8));
  const encKey = await crypto.subtle.importKey('raw', bits.slice(ID_BYTES + AUTH_BYTES), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { id: toBase64Url(bits.slice(0, ID_BYTES)), authKey: toBase64Url(bits.slice(ID_BYTES, ID_BYTES + AUTH_BYTES)), encKey };
}

export async function encrypt(plain: ArrayBuffer, key: CryptoKey): Promise<Encrypted> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { iv: toBase64(iv), data: toBase64(data) };
}

// Échoue (rejette) si le code est faux ou si les données ont été altérées : AES-GCM authentifie le contenu.
export async function decrypt(payload: Encrypted, key: CryptoKey): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(payload.iv) }, key, fromBase64(payload.data));
}
