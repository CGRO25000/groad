import { Link2, MessageCircle, MessageSquareText, QrCode, Radio, Share2, Square } from 'lucide-react';
import { useState } from 'react';
import { useNow } from '@/app/useNow';
import { Panel } from '@/components/Panel';
import { Switch } from '@/components/Switch';
import { useToastStore } from '@/components/toastStore';
import { publicHost, publicLink } from '@/features/cloud/config';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useNavStore } from '@/features/navigation/navStore';
import { isLocalHost, QrCodeImage } from '@/features/share/ShareLinkSection';
import { ageText, NAME_MAX, viewerUrl } from './liveCore';
import { startLive, stopLive } from './liveController';
import { liveShareText, navArrivalMs } from './liveShare';
import { GroupSection } from './group/GroupSection';
import { useLiveStore } from './liveStore';

const BUTTON = 'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';
const PRIMARY = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';
const FIELD = 'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';

function LinkBlock({ id, name, withRoute }: { id: string; name: string; withRoute: boolean }) {
  const [showQr, setShowQr] = useState(false);
  const link = publicLink();
  const url = viewerUrl(link.origin, link.base, id);
  const text = liveShareText(name, withRoute, navArrivalMs());
  const toast = useToastStore.getState().push;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ kind: 'success', message: 'Lien copié.' });
    } catch {
      toast({ kind: 'error', message: 'Copie impossible : utilisez Envoyer ou le QR code.' });
    }
  };

  return (
    <div className="space-y-2">
      {typeof navigator.share === 'function' && (
        <button
          type="button"
          onClick={() => {
            void navigator.share({ title: 'Suivi en direct', text, url }).catch(() => {});
          }}
          className={PRIMARY}
        >
          <Share2 className="size-5" aria-hidden="true" />
          Envoyer le lien
        </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void copy()} className={BUTTON}>
          <Link2 className="size-4" aria-hidden="true" />
          Copier le lien
        </button>
        <button type="button" aria-expanded={showQr} onClick={() => setShowQr((v) => !v)} className={BUTTON}>
          <QrCode className="size-4" aria-hidden="true" />
          {showQr ? 'Masquer le QR code' : 'QR code'}
        </button>
        <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`} target="_blank" rel="noopener noreferrer" className={BUTTON}>
          <MessageCircle className="size-4" aria-hidden="true" />
          WhatsApp
        </a>
        <a href={`sms:?&body=${encodeURIComponent(`${text} ${url}`)}`} className={BUTTON}>
          <MessageSquareText className="size-4" aria-hidden="true" />
          SMS
        </a>
      </div>
      {showQr && (
        <div className="flex justify-center">
          <QrCodeImage text={url} label="QR code du lien de suivi en direct" />
        </div>
      )}
      <label className="block space-y-1 text-sm">
        <span className="text-xs text-muted">Lien de suivi</span>
        <input type="text" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className={`${FIELD} text-sm`} />
      </label>
      {isLocalHost(publicHost()) && (
        <p role="note" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          Adresse locale ({new URL(url).host}) : un autre appareil ne pourra pas ouvrir ce lien tant que l’application n’est pas hébergée.
        </p>
      )}
    </div>
  );
}

function Active() {
  const session = useLiveStore((s) => s.session)!;
  const status = useLiveStore((s) => s.status);
  const error = useLiveStore((s) => s.error);
  const lastSentAt = useLiveStore((s) => s.lastSentAt);
  const gps = useGpsStore((s) => s.status);
  const now = useNow();

  const gpsBlocked = gps === 'denied' || gps === 'unavailable';
  const detail = gpsBlocked
    ? "Le GPS n'est pas autorisé : aucune position n'est envoyée."
    : status === 'error' && error
      ? error
      : lastSentAt === null
        ? 'En attente de la première position GPS…'
        : `Dernière position envoyée ${ageText(now - lastSentAt)}.`;

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 rounded-2xl bg-surface-2 p-3">
        <span aria-hidden="true" className={`mt-1.5 size-3 shrink-0 rounded-full ${gpsBlocked || status === 'error' ? 'bg-danger' : 'animate-pulse bg-emerald-400'}`} />
        <div className="min-w-0">
          <p className="font-semibold">Partage en direct actif</p>
          <p className="text-sm text-muted">{detail}</p>
          {session.withRoute && <p className="mt-1 text-xs text-muted">Position, vitesse, avancement et heure d’arrivée{session.stopOnArrival ? ' ; arrêt automatique à l’arrivée' : ''}.</p>}
        </div>
      </div>
      <LinkBlock id={session.id} name={session.name} withRoute={session.withRoute} />
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-xs text-muted">Gardez Groad ouvert : l’écran reste allumé pendant le partage.</p>
        <button
          type="button"
          aria-label="Arrêter le partage"
          title="Arrêter le partage"
          onClick={() => void stopLive()}
          className="grid size-12 shrink-0 place-items-center rounded-full bg-[#dc2626] text-white shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Square className="size-5 fill-current" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function Start() {
  const starting = useLiveStore((s) => s.status === 'starting');
  const error = useLiveStore((s) => s.error);
  const navName = useNavStore((s) => (s.status === 'running' && s.path ? s.name : null));
  const [name, setName] = useState(() => (useNavStore.getState().status === 'running' ? useNavStore.getState().name : ''));
  const [withRoute, setWithRoute] = useState(true);

  if (starting) {
    return (
      <p role="status" className="rounded-2xl bg-surface-2 px-4 py-3 text-sm font-medium">
        Démarrage du partage…
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm">Vos proches vous voient sur une carte, en direct, sans compte ni application.</p>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Nom affiché (facultatif)</span>
        <input type="text" value={name} maxLength={NAME_MAX} placeholder="Ex. Tour du Jura" onChange={(e) => setName(e.target.value)} className={FIELD} />
      </label>
      {navName !== null ? (
        <Switch checked={withRoute} onChange={setWithRoute} label="Partager aussi le tracé" description="Avancement et heure d’arrivée visibles ; arrêt automatique à l’arrivée." />
      ) : (
        <p className="text-xs text-muted">Lancez une navigation pour partager aussi votre avancement et l’heure d’arrivée.</p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <button type="button" onClick={() => void startLive({ name, withRoute: navName !== null && withRoute, stopOnArrival: true })} className={PRIMARY}>
        <Radio className="size-5" aria-hidden="true" />
        Démarrer le partage en direct
      </button>
      <p className="text-xs text-muted">Seuls le nom, la position (toutes les 10 secondes) et le tracé, s’il est partagé, sont transmis. Tout est effacé à l’arrêt, au plus tard après 12 heures.</p>
    </div>
  );
}

// Suivi en direct : lien de suivi, partage de la position à intervalles réguliers, arrêt à tout moment.
export default function LivePanel() {
  const active = useLiveStore((s) => s.session !== null);
  return (
    <Panel title="Suivi en direct" peek>
      {active ? <Active /> : <Start />}
      <div className="mt-5">
        <GroupSection />
      </div>
    </Panel>
  );
}
