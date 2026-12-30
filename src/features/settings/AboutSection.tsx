import { CircleHelp, Download, MessageSquarePlus, QrCode, Share2 } from 'lucide-react';
import { useState } from 'react';
import { PanelSection } from '@/components/Panel';
import { useToastStore } from '@/components/toastStore';
import { publicLink } from '@/features/cloud/config';
import { isIos, isStandalone, promptInstall, useCanInstall } from '@/app/installPrompt';
import { useUiStore } from '@/app/uiStore';
import { QrCodeImage } from '@/features/share/ShareLinkSection';

const BUTTON = 'flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';
const appUrl = () => `${publicLink().origin}${publicLink().base}`;

// Version, installation sur l'écran d'accueil et invitation à utiliser Groad.
export function AboutSection() {
  const canInstall = useCanInstall();
  const [showQr, setShowQr] = useState(false);
  const toast = useToastStore.getState().push;

  const share = async () => {
    const data = { title: 'Groad', text: 'Groad : navigation GPS off-road, hors ligne (voiture, moto, quad, vélo, randonnée).', url: appUrl() };
    try {
      if (typeof navigator.share === 'function') await navigator.share(data);
      else {
        await navigator.clipboard.writeText(data.url);
        toast({ kind: 'success', message: 'Lien de l\u2019application copié.' });
      }
    } catch {
      /* partage annulé par l'utilisateur */
    }
  };

  return (
    <PanelSection title="À propos">
      <div className="space-y-2">
        <button type="button" onClick={() => useUiStore.getState().togglePanel('help')} className={BUTTON}>
          <CircleHelp className="size-4" aria-hidden="true" />
          Guide d'utilisation
        </button>
        <button type="button" onClick={() => useUiStore.getState().togglePanel('feedback')} className={BUTTON}>
          <MessageSquarePlus className="size-4" aria-hidden="true" />
          Proposer une amélioration
        </button>
        {canInstall && (
          <button type="button" onClick={() => void promptInstall()} className={BUTTON}>
            <Download className="size-4" aria-hidden="true" />
            Installer Groad sur cet appareil
          </button>
        )}
        {!canInstall && !isStandalone() && isIos() && <p className="text-sm text-muted">Sur iPhone et iPad : touchez Partager, puis « Sur l'écran d'accueil ».</p>}
        <button type="button" onClick={() => void share()} className={BUTTON}>
          <Share2 className="size-4" aria-hidden="true" />
          Partager Groad
        </button>
        <button type="button" aria-expanded={showQr} onClick={() => setShowQr((v) => !v)} className={BUTTON}>
          <QrCode className="size-4" aria-hidden="true" />
          {showQr ? 'Masquer le QR code de l\u2019application' : 'QR code de l\u2019application'}
        </button>
        {showQr && (
          <div className="flex justify-center">
            <QrCodeImage text={appUrl()} label="QR code de l'application Groad" />
          </div>
        )}
        <p className="text-xs text-muted">Groad {__APP_VERSION__} · fonds de carte © contributeurs OpenStreetMap, OpenFreeMap</p>
      </div>
    </PanelSection>
  );
}
