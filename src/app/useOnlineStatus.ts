import { useEffect, useState } from 'react';
import { useOfflineModeStore } from '@/features/offline/offlineMode';

// Vrai quand le réseau est disponible et que l'utilisateur n'a pas choisi le mode hors ligne.
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  const offlineMode = useOfflineModeStore((s) => s.on);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return online && !offlineMode;
}
