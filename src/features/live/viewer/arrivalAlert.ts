// Alerte d'arrivée de la page de suivi : notification du navigateur, vibration et bip, avec l'accord de la personne qui suit.
// Elle ne marche que page ouverte (même en arrière-plan) : un site web ne peut pas être réveillé une fois fermé.
export type AlertPermission = 'unsupported' | 'default' | 'granted' | 'denied';

let audio: AudioContext | null = null;

export function alertPermission(): AlertPermission {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

// À appeler dans un geste de l'utilisateur : demande l'autorisation et prépare le son, que le navigateur n'autorise qu'après un geste.
export async function armAlert(): Promise<AlertPermission> {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    // Pas de son sur cet appareil : la vibration et la notification restent.
  }
  if (alertPermission() === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      // Refus ou navigateur sans notifications : l'alerte reste dans la page.
    }
  }
  return alertPermission();
}

function beep(): void {
  if (!audio) return;
  try {
    for (const delay of [0, 0.35]) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      gain.gain.value = 0.2;
      oscillator.frequency.value = 880;
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(audio.currentTime + delay);
      oscillator.stop(audio.currentTime + delay + 0.25);
    }
  } catch {
    // Son refusé : ignoré.
  }
}

export async function fireAlert(title: string, body: string): Promise<void> {
  navigator.vibrate?.([300, 150, 300]);
  beep();
  if (alertPermission() !== 'granted') return;
  const options = { body, tag: 'groad-live', icon: `${import.meta.env.BASE_URL}pwa-192x192.png` };
  // Chrome sur Android n'accepte les notifications que par un service worker.
  let registration: ServiceWorkerRegistration | undefined;
  try {
    registration = await navigator.serviceWorker?.getRegistration();
  } catch {
    registration = undefined;
  }
  try {
    if (registration) await registration.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    // Notification refusée par le navigateur : le bip, la vibration et le titre de la page ont déjà prévenu.
  }
}
