let sentinel: WakeLockSentinel | null = null;

// Empêche la mise en veille de l'écran : sans cela le navigateur suspend le GPS écran verrouillé.
export async function acquireWakeLock(): Promise<void> {
  if (sentinel && !sentinel.released) return;
  if (!('wakeLock' in navigator)) return;
  try {
    sentinel = await navigator.wakeLock.request('screen');
  } catch {
    sentinel = null;
  }
}

export function releaseWakeLock(): void {
  void sentinel?.release().catch(() => {});
  sentinel = null;
}
