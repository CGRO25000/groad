import { describe, expect, it } from 'vitest';
import { crc32, zipStore } from './zip';

const bytes = (text: string) => new TextEncoder().encode(text);

async function read(blob: Blob) {
  const data = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(data.buffer);
  const end = data.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files: { name: string; content: string; crc: number }[] = [];
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(data.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + view.getUint16(local + 26, true);
    files.push({ name, content: new TextDecoder().decode(data.subarray(start, start + size)), crc });
    at += 46 + nameLength;
  }
  return files;
}

describe('crc32', () => {
  it('suit la valeur de référence', () => {
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('zipStore', () => {
  it('range les fichiers avec leur somme de contrôle, accents compris', async () => {
    const zip = zipStore([
      { name: 'jour-1/vue.jpg', data: bytes('abc') },
      { name: 'jour-2/café.jpg', data: bytes('123456789') },
    ]);
    expect(zip.type).toBe('application/zip');
    const files = await read(zip);
    expect(files.map((f) => f.name)).toEqual(['jour-1/vue.jpg', 'jour-2/café.jpg']);
    expect(files.map((f) => f.content)).toEqual(['abc', '123456789']);
    expect(files[1].crc).toBe(0xcbf43926);
  });

  it('accepte une archive vide', async () => {
    expect(await read(zipStore([]))).toEqual([]);
  });
});
