import { ScanLine, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDialogKeys } from '@/components/useDialogKeys';
import { createQrDetector } from './qrScan';
import { openShareLink } from './shareFlow';
import { hashOfScannedText } from './shareLink';
import { useScanStore } from './scanStore';

type Status = { kind: 'starting' } | { kind: 'scanning' } | { kind: 'error'; message: string };

// Scanne le QR code d'un parcours partagé : la caméra reste sur l'appareil, seul le tracé lu passe à l'écran d'import.
export default function QrScanner() {
  const close = useScanStore((s) => s.hide);
  const closeRef = useRef<HTMLButtonElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>({ kind: 'starting' });
  const [note, setNote] = useState<string | null>(null);
  useDialogKeys(close, closeRef);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    let stream: MediaStream | null = null;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        const el = video.current;
        if (!alive || !el) return stop();
        el.srcObject = stream;
        await el.play();
        const detector = createQrDetector();
        setStatus({ kind: 'scanning' });
        const tick = async () => {
          if (!alive) return;
          try {
            for (const code of await detector.detect(el)) {
              const hash = hashOfScannedText(code.rawValue);
              if (hash) {
                close();
                openShareLink(hash);
                return;
              }
              setNote("Ce QR code n'est pas un parcours Groad.");
            }
          } catch {
            /* image pas encore prête : on réessaie */
          }
          timer = window.setTimeout(() => void tick(), 250);
        };
        void tick();
      } catch (error) {
        if (!alive) return;
        const denied = (error as DOMException)?.name === 'NotAllowedError';
        setStatus({
          kind: 'error',
          message: denied
            ? "Accès à la caméra refusé : autorisez-le dans les réglages du navigateur, ou scannez le QR code avec l'appareil photo du téléphone."
            : 'Caméra indisponible sur cet appareil.',
        });
      }
    })();

    return () => {
      alive = false;
      window.clearTimeout(timer);
      stop();
    };
  }, [close]);

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label="Scanner un QR code"
      className="animate-sheet fixed inset-x-0 bottom-0 z-40 flex max-h-[90dvh] flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line md:inset-x-auto md:top-1/2 md:left-1/2 md:w-[26rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl"
    >
      <header className="flex items-center gap-3 px-5 pt-4 pb-2">
        <ScanLine className="size-5 shrink-0 text-accent" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">Scanner un QR code</h2>
        <button type="button" ref={closeRef} aria-label="Fermer le scanner" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" />
        </button>
      </header>
      <div className="space-y-3 px-5 pb-5">
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-black">
          <video ref={video} muted playsInline className="size-full object-cover" aria-label="Image de la caméra" />
        </div>
        <p role="status" className="text-sm">
          {status.kind === 'starting' && 'Démarrage de la caméra…'}
          {status.kind === 'scanning' && (note ?? 'Cadrez le QR code d’un parcours Groad.')}
          {status.kind === 'error' && status.message}
        </p>
        <p className="text-xs text-muted">L'image de la caméra est analysée sur l'appareil et n'est ni enregistrée ni envoyée.</p>
      </div>
    </section>
  );
}
