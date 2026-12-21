import { Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IconButton } from '@/components/IconButton';
import { nudgeZoom } from '@/features/gps/followController';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useMapStore } from './mapStore';

export function ZoomButtons() {
  const map = useMapStore((s) => s.map);
  return (
    <>
      <IconButton label="Zoom avant" disabled={!map} onClick={() => nudgeZoom(1) || map?.zoomIn({ duration: 200 })}>
        <Plus />
      </IconButton>
      <IconButton label="Zoom arrière" disabled={!map} onClick={() => nudgeZoom(-1) || map?.zoomOut({ duration: 200 })}>
        <Minus />
      </IconButton>
    </>
  );
}

export function CompassButton() {
  const map = useMapStore((s) => s.map);
  const headingUp = useGpsStore((s) => s.follow === 'heading');
  const [bearing, setBearing] = useState(0);

  useEffect(() => {
    if (!map) return;
    const update = () => setBearing(map.getBearing());
    update();
    map.on('rotate', update);
    return () => {
      map.off('rotate', update);
    };
  }, [map]);

  // Carte au nord et sans suivi du cap : la boussole n'apprend rien.
  if (Math.abs(bearing) < 1 && !headingUp) return null;

  return (
    <IconButton
      label="Orienter la carte vers le nord"
      disabled={!map}
      active={headingUp}
      onClick={() => {
        if (headingUp) useGpsStore.getState().setFollow('follow');
        map?.easeTo({ bearing: 0, duration: 300 });
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)` }}>
        <path d="M12 2.5 17.5 14h-11Z" fill="#e5484d" />
        <path d="M12 21.5 6.5 14h11Z" fill="currentColor" opacity="0.55" />
      </svg>
    </IconButton>
  );
}
