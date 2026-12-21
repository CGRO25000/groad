import { Locate, LocateFixed, Navigation } from 'lucide-react';
import { IconButton } from '@/components/IconButton';
import { useMapStore } from '@/features/map/mapStore';
import { startGps } from './gpsService';
import { useGpsStore } from './gpsStore';

// Un appui enchaîne : démarrer le GPS et suivre, puis orienter dans le sens du déplacement, puis revenir au nord.
// Si la carte a été déplacée à la main, un appui recentre sur la position.
export function LocateButton() {
  const map = useMapStore((s) => s.map);
  const status = useGpsStore((s) => s.status);
  const follow = useGpsStore((s) => s.follow);
  const searching = status === 'searching';

  function onClick() {
    const { setFollow } = useGpsStore.getState();
    if (status === 'off' || status === 'denied' || status === 'unavailable') {
      setFollow('follow');
      startGps();
    } else if (follow === 'off' || follow === 'heading') {
      setFollow('follow');
    } else {
      setFollow('heading');
    }
  }

  const label =
    follow === 'off'
      ? status === 'off'
        ? 'Ma position'
        : 'Recentrer sur ma position'
      : follow === 'follow'
        ? "Orienter la carte dans le sens du déplacement"
        : 'Carte orientée vers le nord';

  return (
    <IconButton
      label={label}
      onClick={onClick}
      disabled={!map}
      active={follow !== 'off'}
      className={searching ? 'animate-pulse' : ''}
    >
      {follow === 'heading' ? <Navigation /> : follow === 'follow' ? <LocateFixed /> : <Locate />}
    </IconButton>
  );
}
