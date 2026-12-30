export const GRAVITY = 9.80665;

// Seuil du choc, en g (mesure du téléphone, gravité comprise) : les chocs d'un tout-terrain ordinaire restent sous 4 g, une chute ou un choc violent le dépassent.
export type Sensitivity = 'standard' | 'strict';
export const IMPACT_G: Record<Sensitivity, number> = { standard: 4.5, strict: 6.5 };

// Vitesse minimale avant le choc : sans elle, un téléphone qui tombe de la poche ne déclenche rien.
export const MIN_SPEED_MS = 2.5;
const SPEED_WINDOW_MS = 5_000;
const SPEED_STEP_MS = 250;
// Après le choc le téléphone rebondit : on attend qu'il se pose avant de juger s'il est immobile.
const SETTLE_MS = 1_500;
// Immobile : l'accélération mesurée reste à ±2,5 m/s² de la gravité.
const QUIET_BAND = 2.5;
export const QUIET_MS = 6_000;
// Passé ce délai sans immobilité durable, le choc est classé comme un simple cahot.
const MAX_WAIT_MS = 25_000;
// Le véhicule repart : ce n'était pas une chute.
const RESUME_SPEED_MS = 3;

// Détecte « choc violent à vitesse de route, puis immobilité » : feed() renvoie true une fois, quand les deux conditions sont réunies.
export class CrashDetector {
  private speeds: { t: number; v: number }[] = [];
  private impactAt: number | null = null;
  private quietSince: number | null = null;
  private impactMs2: number;

  constructor(sensitivity: Sensitivity = 'standard') {
    this.impactMs2 = IMPACT_G[sensitivity] * GRAVITY;
  }

  private recentSpeed(): number {
    return this.speeds.reduce((max, s) => Math.max(max, s.v), 0);
  }

  reset(): void {
    this.impactAt = null;
    this.quietSince = null;
  }

  // t : instant de la mesure (ms) · accel : norme de l'accélération mesurée (m/s², gravité comprise) · speed : vitesse GPS (m/s) ou null.
  feed(t: number, accel: number, speed: number | null): boolean {
    if (speed !== null && Number.isFinite(speed)) {
      const last = this.speeds.at(-1);
      if (!last || t - last.t >= SPEED_STEP_MS) this.speeds.push({ t, v: Math.max(0, speed) });
      while (this.speeds.length > 0 && t - this.speeds[0].t > SPEED_WINDOW_MS) this.speeds.shift();
    }
    if (!Number.isFinite(accel)) return false;

    if (this.impactAt === null) {
      if (accel >= this.impactMs2 && this.recentSpeed() >= MIN_SPEED_MS) {
        this.impactAt = t;
        this.quietSince = null;
      }
      return false;
    }

    const since = t - this.impactAt;
    if (since > MAX_WAIT_MS) {
      this.reset();
      return false;
    }
    if (since < SETTLE_MS) return false;
    if (speed !== null && speed >= RESUME_SPEED_MS) {
      this.reset();
      return false;
    }
    if (Math.abs(accel - GRAVITY) > QUIET_BAND) {
      this.quietSince = null;
      return false;
    }
    this.quietSince ??= t;
    if (t - this.quietSince >= QUIET_MS) {
      this.reset();
      return true;
    }
    return false;
  }
}
