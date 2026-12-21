import { describe, expect, it } from 'vitest';
import { coordRows, rescueMessage } from './message';

describe('coordonnées de secours', () => {
  it('donne tous les systèmes utiles en Suisse', () => {
    const rows = coordRows([7.43864, 46.95108]);
    expect(rows.map((r) => r.id)).toEqual(['wgs84', 'dms', 'lv95', 'lambert93', 'pluscode']);
    expect(rows[0].value).toBe('46.95108, 7.43864');
    expect(rows[2].value).toMatch(/^2'600'0\d\d \/ 1'199'9\d\d$|^2'600'00\d \/ 1'200'00\d$/);
  });

  it('ne propose que les systèmes valables sur place', () => {
    expect(coordRows([2.35, 48.85]).map((r) => r.id)).toEqual(['wgs84', 'dms', 'lambert93', 'pluscode']);
    expect(coordRows([-74, 40.7]).map((r) => r.id)).toEqual(['wgs84', 'dms', 'pluscode']);
  });

  it('compose un message complet avec lien de carte', () => {
    const text = rescueMessage([7.43864, 46.95108], { at: new Date(2026, 5, 15, 14, 5), accuracyM: 8.4, eleM: 1234.6 });
    expect(text).toContain('précision ±8 m');
    expect(text).toContain('altitude 1235 m');
    expect(text).toContain('LV95)');
    expect(text).toContain('Plus code : ');
    expect(text.split('\n').at(-1)).toBe('https://www.openstreetmap.org/?mlat=46.95108&mlon=7.43864#map=17/46.95108/7.43864');
  });
});
