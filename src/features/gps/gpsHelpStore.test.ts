import { describe, expect, it } from 'vitest';
import { locationSteps, platformOf } from './gpsHelpStore';

describe('aide à la localisation', () => {
  it("reconnaît l'appareil depuis l'agent utilisateur", () => {
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('ios');
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios');
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('desktop');
    expect(platformOf('Mozilla/5.0 (Linux; Android 14; Pixel 7)')).toBe('android');
    expect(platformOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('desktop');
  });

  it('donne des étapes pour chaque appareil', () => {
    for (const platform of ['ios', 'android', 'desktop'] as const) expect(locationSteps(platform).length).toBeGreaterThanOrEqual(2);
  });
});
