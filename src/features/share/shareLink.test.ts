import { describe, expect, it } from 'vitest';
import type { LngLat } from '@/lib/geo';
import { decodeShared, encodeShared, fitShared, hashOfScannedText, LINK_MAX_CHARS, payloadOfHash, QR_MAX_CHARS, ShareError, shareUrl } from './shareLink';

// Tracé sinueux d'environ 60 km, un point tous les 20 m.
function wavy(n: number): LngLat[] {
  return Array.from({ length: n }, (_, i) => [7 + i * 0.00025 + Math.sin(i / 40) * 0.004, 47 + Math.sin(i / 90) * 0.02 + Math.cos(i / 13) * 0.0003]);
}

describe('lien de partage', () => {
  it('restitue le tracé à 1 m près, avec le nom accentué et le véhicule', () => {
    const coords: LngLat[] = [
      [7.18, 47.19],
      [7.1853, 47.1976],
      [-122.4194, 37.7749],
      [7.2, -0.0001],
    ];
    const decoded = decodeShared(encodeShared({ name: 'Col de la Réchesse 🚙', activity: 'moto', coords }));
    expect(decoded.name).toBe('Col de la Réchesse 🚙');
    expect(decoded.activity).toBe('moto');
    expect(decoded.coords).toHaveLength(4);
    decoded.coords.forEach(([lng, lat], i) => {
      expect(lng).toBeCloseTo(coords[i][0], 5);
      expect(lat).toBeCloseTo(coords[i][1], 5);
    });
  });

  it("simplifie pour tenir dans la taille d'un lien ou d'un QR code et garde les extrémités", () => {
    const coords = wavy(3000);
    const link = fitShared({ name: 'Grande boucle', activity: '4x4', coords }, LINK_MAX_CHARS);
    const qr = fitShared({ name: 'Grande boucle', activity: '4x4', coords }, QR_MAX_CHARS);
    expect(link.payload.length).toBeLessThanOrEqual(LINK_MAX_CHARS);
    expect(qr.payload.length).toBeLessThanOrEqual(QR_MAX_CHARS);
    expect(qr.points).toBeLessThan(link.points);
    expect(qr.toleranceM).toBeGreaterThanOrEqual(link.toleranceM);
    const back = decodeShared(link.payload);
    expect(back.coords[0][0]).toBeCloseTo(coords[0][0], 5);
    expect(back.coords.at(-1)![1]).toBeCloseTo(coords.at(-1)![1], 5);
  });

  it('ne grossit pas la tolérance quand le tracé tient déjà dans la taille demandée', () => {
    const fit = fitShared({ name: 'x', activity: 'vtt', coords: wavy(60) }, LINK_MAX_CHARS);
    expect(fit.payload.length).toBeLessThan(LINK_MAX_CHARS);
    expect(fit.toleranceM).toBe(5);
    expect(decodeShared(fit.payload).coords.length).toBe(fit.points);
  });

  it('refuse un lien coupé, falsifié ou hors limites', () => {
    const payload = encodeShared({ name: 'x', activity: '4x4', coords: wavy(50) });
    expect(() => decodeShared(payload.slice(0, payload.length - 9))).toThrow(ShareError);
    expect(() => decodeShared('<script>')).toThrow(ShareError);
    expect(() => decodeShared('')).toThrow(ShareError);
    expect(() => decodeShared(encodeShared({ name: 'x', activity: '4x4', coords: [[300, 10], [301, 11]] }))).toThrow(ShareError);
    expect(() => decodeShared(`${payload}AAAA`)).toThrow(ShareError);
  });

  it('lit uniquement le fragment attendu', () => {
    expect(shareUrl('https://exemple.org/app/', 'AbC_-1')).toBe('https://exemple.org/app/#r1=AbC_-1');
    expect(payloadOfHash('#r1=AbC_-1')).toBe('AbC_-1');
    expect(payloadOfHash('#autre=AbC')).toBeNull();
    expect(payloadOfHash('#r1=a b')).toBeNull();
    expect(payloadOfHash('')).toBeNull();
  });

  it('ne retient d’un QR code que le fragment de partage', () => {
    expect(hashOfScannedText(' https://exemple.org/app/#r1=AbC_-1 ')).toBe('#r1=AbC_-1');
    expect(hashOfScannedText('#r1=AbC_-1')).toBe('#r1=AbC_-1');
    expect(hashOfScannedText('https://exemple.org/app/')).toBeNull();
    expect(hashOfScannedText('https://exemple.org/#r2=AbC')).toBeNull();
    expect(hashOfScannedText('javascript:alert(1)#r1=AbC')).toBeNull();
    expect(hashOfScannedText('WIFI:S:reseau;T:WPA;P:secret;;')).toBeNull();
    expect(hashOfScannedText(`https://x.org/#r1=${'A'.repeat(20_000)}`)).toBeNull();
  });
});
