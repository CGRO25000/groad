import { useEffect, useState } from 'react';

// Une application installée sur téléphone occupe déjà tout l'écran.
const installedOnPhone = () =>
  (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches) &&
  window.matchMedia('(pointer: coarse)').matches;

const supported = typeof document !== 'undefined' && document.fullscreenEnabled === true && !installedOnPhone();

export function useFullscreen() {
  const [active, setActive] = useState(() => !!document.fullscreenElement);

  useEffect(() => {
    const sync = () => setActive(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  const toggle = () => {
    const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    action.catch(() => {});
  };

  return { supported, active, toggle };
}
