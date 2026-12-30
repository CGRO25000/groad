import { describe, expect, it } from 'vitest';
import type { Fix } from '@/features/gps/gpsStore';
import type { LngLat } from '@/lib/geo';
import { ageText, cleanName, fitRoute, idFromHash, parseCreated, parseSnapshot, positionOf, shouldSend, viewerUrl, type LivePosition } from './liveCore';

const ID = 'AbCdEfGhIjKlMnOpQrStUv';

const fix = (patch: Partial<Fix> = {}): Fix => ({ lng: 7.123456789, lat: 47.987654321, accuracy: 6.6, altitude: null, heading: null, speed: null, timestamp: 1_000, ...patch });
const position = (patch: Partial<LivePosition> = {}): LivePosition => ({ lng: 7.1, lat: 47.9, accuracy: 5, speed: 0, heading: null, at: 0, ...patch });

describe('position partagée', () => {
  it('arrondit à environ un mètre et borne le cap', () => {
    expect(positionOf(fix(), 12.345, 365)).toEqual({ lng: 7.12346, lat: 47.98765, accuracy: 7, speed: 12.3, heading: 5, at: 1_000 });
    expect(positionOf(fix(), null, null)).toMatchObject({ speed: null, heading: null });
    expect(positionOf(fix(), -3, -10)).toMatchObject({ speed: 0, heading: 350 });
  });
});

describe('cadence d’envoi', () => {
  const last = { at: 100_000, lng: 7.1, lat: 47.9 };

  it('envoie tout de suite la première position', () => {
    expect(shouldSend(null, 0, position())).toBe(true);
  });

  it('envoie toutes les 10 s en mouvement', () => {
    const moving = position({ speed: 8 });
    expect(shouldSend(last, 109_000, moving)).toBe(false);
    expect(shouldSend(last, 110_000, moving)).toBe(true);
  });

  it('ménage les envois à l’arrêt : 30 s', () => {
    const still = position({ speed: 0.1 });
    expect(shouldSend(last, 125_000, still)).toBe(false);
    expect(shouldSend(last, 130_000, still)).toBe(true);
  });

  it('considère le déplacement même sans vitesse mesurée', () => {
    // 0,001° de latitude ≈ 111 m.
    expect(shouldSend(last, 111_000, position({ speed: null, lat: 47.901 }))).toBe(true);
  });
});

describe('tracé partagé', () => {
  const line: LngLat[] = Array.from({ length: 2000 }, (_, i) => [7 + i * 0.0001, 47 + Math.sin(i / 7) * 0.001]);

  it('est réduit à la limite, extrémités conservées', () => {
    const fitted = fitRoute(line, 300);
    expect(fitted.length).toBeLessThanOrEqual(300);
    expect(fitted.length).toBeGreaterThan(20);
    expect(fitted[0]).toEqual([7, 47]);
    expect(fitted[fitted.length - 1][0]).toBeCloseTo(7 + 1999 * 0.0001, 5);
  });

  it('ne partage rien sans tracé exploitable', () => {
    expect(fitRoute([])).toEqual([]);
    expect(fitRoute([[7, 47]])).toEqual([]);
  });
});

describe('lien et identifiants', () => {
  it('compose l’adresse de la page de suivi avec l’identifiant en fragment', () => {
    expect(viewerUrl('https://groad.example', '/', ID)).toBe(`https://groad.example/live.html#${ID}`);
  });

  it('ne retient que des identifiants de la bonne forme', () => {
    expect(idFromHash(`#${ID}`)).toBe(ID);
    expect(idFromHash('#court')).toBeNull();
    expect(idFromHash(`#${ID}x`)).toBeNull();
    expect(idFromHash(`#<script>alert(1)</script>${ID}`)).toBeNull();
    expect(idFromHash('')).toBeNull();
  });

  it('nettoie le nom affiché', () => {
    expect(cleanName('  Tour   du  Jura \n')).toBe('Tour du Jura');
    expect(cleanName('x'.repeat(100))).toHaveLength(60);
  });
});

describe('âge de la position', () => {
  it('se dit en clair', () => {
    expect(ageText(2_000)).toBe("à l'instant");
    expect(ageText(12_000)).toBe('il y a 12 s');
    expect(ageText(3 * 60_000 + 5_000)).toBe('il y a 3 min');
    expect(ageText(2 * 3600_000)).toBe('il y a 2 h');
    expect(ageText(2 * 3600_000 + 5 * 60_000)).toBe('il y a 2 h 05');
    expect(ageText(-500)).toBe("à l'instant");
  });
});

describe('réponses du serveur', () => {
  const valid = { name: 'Tour du Jura', route: [[7, 47], [7.1, 47.1]], position: { lng: 7.05, lat: 47.05, accuracy: 8, speed: 5, heading: 90, at: 1000 }, ended: false, startedAt: 500, updatedAt: 1000, now: 4000 };

  it('accepte un partage complet', () => {
    expect(parseSnapshot(valid)).toEqual({ ...valid, returnBy: null, route: [[7, 47], [7.1, 47.1]] });
    expect(parseSnapshot({ ...valid, returnBy: 5000 })?.returnBy).toBe(5000);
    expect(parseSnapshot({ ...valid, returnBy: 'demain' })?.returnBy).toBeNull();
  });

  it('accepte un partage sans position ni tracé', () => {
    expect(parseSnapshot({ name: 'Moto', startedAt: 1, now: 2, ended: false })).toEqual({ name: 'Moto', route: null, position: null, returnBy: null, ended: false, startedAt: 1, updatedAt: null, now: 2 });
  });

  it('écarte ce qui est hors limites ou mal formé', () => {
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot({ name: 'x' })).toBeNull();
    expect(parseSnapshot({ ...valid, position: { ...valid.position, lat: 123 } })?.position).toBeNull();
    expect(parseSnapshot({ ...valid, position: { lng: 'a', lat: 1, at: 1 } })?.position).toBeNull();
    expect(parseSnapshot({ ...valid, route: [[7, 47], [999, 0]] })?.route).toBeNull();
    expect(parseSnapshot({ ...valid, route: [[7, 47]] })?.route).toBeNull();
    expect(parseSnapshot({ ...valid, name: 12 })?.name).toBe('');
  });

  it('vérifie la forme de la réponse à la création', () => {
    expect(parseCreated({ id: ID, key: 'k'.repeat(32) })).toEqual({ id: ID, key: 'k'.repeat(32) });
    expect(parseCreated({ id: 'court', key: 'k'.repeat(32) })).toBeNull();
    expect(parseCreated({ id: ID, key: 'trop court' })).toBeNull();
    expect(parseCreated({ id: ID, key: '../../etc/passwd/................' })).toBeNull();
    expect(parseCreated({ id: ID })).toBeNull();
  });
});
