import { describe, expect, it } from 'vitest';
import type { LiveSnapshot } from '../liveCore';
import { farthest, groupLink, ridersOf } from './groupCore';
import { idsFromHash, idsFromText } from '../liveCore';

const A = 'A'.repeat(22);
const B = 'B'.repeat(22);
const C = 'C'.repeat(22);

const snap = (lng: number, lat: number, over: Partial<LiveSnapshot> = {}): LiveSnapshot => ({
  name: 'Anne',
  route: null,
  position: { lng, lat, accuracy: 5, speed: 4, heading: 0, at: 0 },
  returnBy: null,
  ended: false,
  startedAt: 0,
  updatedAt: 1_000_000,
  now: 1_030_000,
  ...over,
});

describe('ridersOf', () => {
  const members = [{ id: A, label: '' }, { id: B, label: 'Bruno' }, { id: C, label: '' }];

  it('mesure l\'âge à l\'heure du serveur puis au temps écoulé depuis la lecture, et la distance à soi', () => {
    const riders = ridersOf(members, { [A]: snap(7.0, 47.0), [B]: snap(7.0, 47.1), [C]: null }, [7.0, 47.0], 5_000, 0, true);
    expect(riders[0]).toMatchObject({ name: 'Anne', ageMs: 35_000, ended: false, distanceM: 0 });
    expect(riders[1]?.name).toBe('Bruno');
    expect(riders[1]?.distanceM).toBeGreaterThan(10_000);
    expect(riders[2]).toMatchObject({ ended: true, lngLat: null, name: 'Membre 3' });
  });

  it('ne dit pas « terminé » avant la première lecture', () => {
    expect(ridersOf(members, {}, null, 0, 0, false).every((r) => !r.ended)).toBe(true);
  });

  it('signale une heure de retour dépassée', () => {
    const [rider] = ridersOf([members[0]!], { [A]: snap(7, 47, { returnBy: 1_000_000 }) }, null, 0, 0, true);
    expect(rider?.lateMs).toBe(30_000);
    const [early] = ridersOf([members[0]!], { [A]: snap(7, 47, { returnBy: 2_000_000 }) }, null, 0, 0, true);
    expect(early?.lateMs).toBeNull();
  });

  it('trouve le membre le plus éloigné', () => {
    const riders = ridersOf(members, { [A]: snap(7.0, 47.01), [B]: snap(7.0, 47.2), [C]: snap(7.0, 47.05) }, [7.0, 47.0], 0, 0, true);
    expect(farthest(riders)?.id).toBe(B);
    expect(farthest(ridersOf(members, {}, null, 0, 0, true))).toBeNull();
  });
});

describe('identifiants de groupe', () => {
  it('lit un lien de groupe et refuse un identifiant invalide ou en double', () => {
    expect(idsFromHash(`#${A},${B}`)).toEqual([A, B]);
    expect(idsFromHash(`#${A},court`)).toEqual([]);
    expect(idsFromHash(`#${A},${A}`)).toEqual([]);
  });

  it('retrouve les identifiants dans un texte collé', () => {
    expect(idsFromText(`Suivez-moi : https://x.test/live.html#${A}`)).toEqual([A]);
    expect(idsFromText(`https://x.test/live.html#${A},${B} et https://x.test/live.html#${C}`)).toEqual([A, B, C]);
    expect(idsFromText(`${A}, ${B}`)).toEqual([A, B]);
    expect(idsFromText('rien ici')).toEqual([]);
  });

  it('construit le lien du groupe', () => {
    expect(groupLink('https://x.test', '/', [A, B])).toBe(`https://x.test/live.html#${A},${B}`);
  });
});
