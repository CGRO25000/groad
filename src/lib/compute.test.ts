import { describe, expect, it } from 'vitest';
import { runCompute } from './compute';

// Sans Worker (environnement de test), le calcul se fait sur place.
describe('calculs hors du fil principal', () => {
  it('exécute le calcul de repli quand aucun Worker n’existe', async () => {
    const parsed = await runCompute({ kind: 'geo', text: '<gpx/>' }, () => ({ format: 'gpx', tracks: [], lines: [], waypoints: [] }));
    expect(parsed.format).toBe('gpx');
  });

  it('propage les erreurs du calcul de repli telles quelles', async () => {
    await expect(
      runCompute({ kind: 'geo', text: '' }, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
  });
});
