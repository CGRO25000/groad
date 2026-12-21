import { LocateFixed, X } from 'lucide-react';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useWelcomeStore } from './welcomeStore';

// Premier lancement : la carte s'ouvre sur la Suisse. Propose de la centrer sur la position, sans rien demander avant le toucher.
export function WelcomeCard() {
  const done = useWelcomeStore((s) => s.done);
  const gps = useGpsStore((s) => s.status);
  if (done || gps !== 'off') return null;

  const finish = useWelcomeStore.getState().finish;
  return (
    <section aria-label="Bienvenue" className="pointer-events-auto w-full rounded-3xl bg-surface/95 p-3 shadow-lg ring-1 ring-line backdrop-blur-md">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Bienvenue sur Groad</h2>
          <p className="mt-0.5 text-sm text-muted">Vos parcours restent sur cet appareil. Centrez la carte sur votre position pour commencer.</p>
        </div>
        <button
          type="button"
          aria-label="Fermer la bienvenue"
          onClick={finish}
          className="-mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        onClick={() => {
          useGpsStore.getState().setFollow('follow');
          startGps();
          finish();
        }}
        className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <LocateFixed className="size-4" aria-hidden="true" />
        Centrer sur ma position
      </button>
    </section>
  );
}
