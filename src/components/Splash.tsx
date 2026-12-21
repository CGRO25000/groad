import { useEffect, useRef } from 'react';
import { Logo, Wordmark } from '@/components/brand/Logo';

// L'animation de tracé ne se joue qu'une fois : les écrans d'attente suivants reprennent le logo déjà dessiné.
let played = false;

export function Splash({ message = 'Chargement de la carte…' }: { message?: string }) {
  const first = useRef(!played);
  useEffect(() => {
    played = true;
  }, []);
  return (
    <div role="status" className="absolute inset-0 grid place-items-center bg-surface">
      <div className="flex flex-col items-center gap-3 text-muted">
        <Logo size={104} animated={first.current} pulse decorative />
        <Wordmark className="animate-rise block text-3xl text-fg" />
        <p className="text-sm">{message}</p>
      </div>
    </div>
  );
}
