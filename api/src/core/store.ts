import { createHash, timingSafeEqual } from 'node:crypto';

// Stockage de documents JSON par clé. Une implémentation mémoire (essais, développement) et une implémentation Azure Blob (production).
export interface DocStore {
  get<T>(key: string): Promise<T | null>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

export class MemoryStore implements DocStore {
  private docs = new Map<string, string>();

  async get<T>(key: string): Promise<T | null> {
    const raw = this.docs.get(key);
    return raw === undefined ? null : (JSON.parse(raw) as T);
  }

  async put(key: string, value: unknown): Promise<void> {
    this.docs.set(key, JSON.stringify(value));
  }

  async delete(key: string): Promise<void> {
    this.docs.delete(key);
  }

  get size(): number {
    return this.docs.size;
  }
}

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

// Comparaison à durée constante de deux empreintes hexadécimales.
export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}
