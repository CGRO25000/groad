import { useEffect } from 'react';
import { attitudeOf, headingOf, normalizeScreenAngle, smoothVector, toScreen, upVector, type Vec3 } from './tilt';
import { useTiltStore } from './tiltStore';

// Au plus dix mises à jour par seconde : les capteurs en envoient bien davantage.
const MIN_INTERVAL_MS = 100;
// Sans aucun événement pendant ce délai, l'appareil n'a pas de capteur (ordinateur).
const SILENCE_MS = 2500;

type OrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };

const screenAngle = (): number => normalizeScreenAngle(screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0);

// Lit les capteurs d'orientation tant que la fiche est ouverte.
export function useTiltSensor(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      useTiltStore.getState().setStatus('unsupported');
      return;
    }
    let up: Vec3 | null = null;
    let headingVec: [number, number] | null = null;
    let last = 0;
    let received = false;

    const handle = (event: Event, absoluteEvent: boolean) => {
      const e = event as OrientationEvent;
      if (e.beta === null || e.gamma === null) return;
      received = true;
      const now = performance.now();
      if (now - last < MIN_INTERVAL_MS) return;
      last = now;

      const mounting = useTiltStore.getState().mounting;
      const angle = screenAngle();
      up = smoothVector(up, upVector(e.beta, e.gamma));
      const raw = attitudeOf(toScreen(up, angle), mounting);

      const heading = headingOf(
        { alpha: e.alpha, beta: e.beta, gamma: e.gamma, absolute: absoluteEvent || e.absolute, compassHeading: e.webkitCompassHeading ?? null },
        mounting,
        angle,
      );
      let smoothed: number | null = null;
      if (heading !== null) {
        const r = (heading * Math.PI) / 180;
        headingVec = headingVec ? [headingVec[0] * 0.7 + Math.sin(r) * 0.3, headingVec[1] * 0.7 + Math.cos(r) * 0.3] : [Math.sin(r), Math.cos(r)];
        smoothed = ((Math.atan2(headingVec[0], headingVec[1]) * 180) / Math.PI + 360) % 360;
      }
      useTiltStore.getState().setLive(raw, smoothed);
    };

    const plain = (e: Event) => handle(e, false);
    const absolute = (e: Event) => handle(e, true);
    window.addEventListener('deviceorientation', plain);
    window.addEventListener('deviceorientationabsolute', absolute);
    const timer = setTimeout(() => {
      const status = useTiltStore.getState().status;
      if (!received && status !== 'denied' && status !== 'asking') useTiltStore.getState().setStatus('unsupported');
    }, SILENCE_MS);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('deviceorientation', plain);
      window.removeEventListener('deviceorientationabsolute', absolute);
    };
  }, [enabled]);
}
