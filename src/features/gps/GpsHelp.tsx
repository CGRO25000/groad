import { MapPinOff, X } from 'lucide-react';
import { useRef } from 'react';
import { useDialogKeys } from '@/components/useDialogKeys';
import { isNative } from '@/lib/platform';
import { locationSteps, NATIVE_LOCATION_STEPS, platformOf, useGpsHelpStore } from './gpsHelpStore';
import { startGps } from './gpsService';
import { useGpsStore } from './gpsStore';
import { openNativeSettings } from './nativeGps';

// Explique comment autoriser la position ; le navigateur ne redemande pas l'autorisation une fois refusée.
export default function GpsHelp() {
  const close = useGpsHelpStore((s) => s.hide);
  const status = useGpsStore((s) => s.status);
  const issue = useGpsStore((s) => s.issue);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogKeys(close, closeRef);
  const native = isNative();
  const steps = native ? NATIVE_LOCATION_STEPS : locationSteps(platformOf(navigator.userAgent, navigator.maxTouchPoints));
  const blocked = status === 'denied';
  const intro = native
    ? issue === 'services'
      ? 'La localisation du téléphone est désactivée.'
      : blocked
        ? 'Groad n’est pas autorisé à utiliser la position.'
        : 'Aucune position reçue : autorisation manquante, localisation éteinte ou GPS sans vue du ciel.'
    : blocked
      ? 'La position est bloquée pour ce site. Le navigateur ne pose plus la question : il faut la rouvrir dans ses réglages.'
      : 'La position est indisponible : réglage bloqué, GPS éteint ou connexion non sécurisée (HTTPS requis).';

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label="Autoriser la localisation"
      className="animate-sheet fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line md:inset-x-auto md:top-1/2 md:left-1/2 md:w-[26rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl"
    >
      <header className="flex items-center gap-3 px-5 pt-4 pb-2">
        <MapPinOff className="size-5 shrink-0 text-accent" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 text-lg font-semibold">Autoriser la localisation</h2>
        <button type="button" ref={closeRef} aria-label="Fermer l'aide" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 pb-5 text-sm">
        <p>{intro}</p>
        <ol className="list-decimal space-y-2 pl-5">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="text-muted">Les intitulés varient selon la version du système. Votre position reste sur l'appareil : elle n'est envoyée à aucun serveur.</p>
        {native && (
          <button
            type="button"
            onClick={() => void openNativeSettings()}
            className="min-h-11 w-full rounded-2xl bg-surface-2 px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Ouvrir les réglages de l’application
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            close();
            startGps();
          }}
          className="min-h-11 w-full rounded-2xl bg-accent px-4 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Réessayer
        </button>
      </div>
    </section>
  );
}
