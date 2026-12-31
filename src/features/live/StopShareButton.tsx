import { LocateOff } from 'lucide-react';
import { stopLive } from './liveController';

// Arrêt du partage de position : bulle violette à la position barrée, pour ne pas la confondre avec l'arrêt rouge de la navigation.
export function StopShareButton({ size = 'size-12' }: { size?: 'size-11' | 'size-12' | 'size-14' }) {
  return (
    <button
      type="button"
      aria-label="Arrêter le partage de position"
      title="Arrêter le partage de position"
      onClick={() => void stopLive()}
      className={`grid shrink-0 place-items-center rounded-full bg-[#4338ca] text-white shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${size}`}
    >
      <LocateOff className="size-5" aria-hidden="true" />
    </button>
  );
}
