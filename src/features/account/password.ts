import type { PasswordLock } from './accounts';

const ITERATIONS = 210_000;
const encoder = new TextEncoder();

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string): Uint8Array => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function createLock(password: string, iterations = ITERATIONS): Promise<PasswordLock> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { algo: 'pbkdf2-sha256', iterations, salt: toBase64(salt), hash: toBase64(await derive(password, salt, iterations)) };
}

export async function verifyLock(password: string, lock: PasswordLock): Promise<boolean> {
  try {
    const expected = fromBase64(lock.hash);
    const actual = await derive(password, fromBase64(lock.salt), lock.iterations);
    if (expected.length !== actual.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= expected[i] ^ actual[i];
    return diff === 0;
  } catch {
    return false;
  }
}
