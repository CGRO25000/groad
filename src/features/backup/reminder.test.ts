import { describe, expect, it } from 'vitest';
import { shouldRemind } from './reminder';

const DAY = 86_400_000;
const now = 1_800_000_000_000;

describe('shouldRemind', () => {
  it("ne rappelle rien tant qu'il y a peu à perdre", () => {
    expect(shouldRemind({ now, lastBackup: null, snoozedUntil: null, items: 2 })).toBe(false);
    expect(shouldRemind({ now, lastBackup: null, snoozedUntil: null, items: 3 })).toBe(true);
  });

  it('rappelle au-delà de 30 jours sans sauvegarde', () => {
    expect(shouldRemind({ now, lastBackup: now - 10 * DAY, snoozedUntil: null, items: 5 })).toBe(false);
    expect(shouldRemind({ now, lastBackup: now - 31 * DAY, snoozedUntil: null, items: 1 })).toBe(true);
    expect(shouldRemind({ now, lastBackup: now - 31 * DAY, snoozedUntil: null, items: 0 })).toBe(false);
  });

  it('respecte le report du rappel', () => {
    expect(shouldRemind({ now, lastBackup: null, snoozedUntil: now + DAY, items: 10 })).toBe(false);
    expect(shouldRemind({ now, lastBackup: null, snoozedUntil: now - 1, items: 10 })).toBe(true);
  });
});
