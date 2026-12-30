// Environnement d'exécution : navigateur ou application Android/iOS (Capacitor). Sans dépendance : lu au démarrage, sans charger Capacitor.

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

const capacitor = (): CapacitorGlobal | undefined => (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;

export const isNative = (): boolean => capacitor()?.isNativePlatform?.() === true;

export type PlatformName = 'android' | 'ios' | 'web';

export function platformName(): PlatformName {
  const name = capacitor()?.getPlatform?.();
  return name === 'android' || name === 'ios' ? name : 'web';
}
