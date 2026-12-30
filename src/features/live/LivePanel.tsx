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
      toast({ kind: 'error', message: 'Copie impossible : utilisez Partager ou le QR code.' });
    }
  };

  return (
    <div className="space-y-2">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Lien de suivi</span>
        <input type="text" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className={`${FIELD} text-sm`} />
      </label>
      <p className="text-xs text-muted">Envoyez ce lien à la personne qui doit vous suivre : il suffit de l’ouvrir dans un navigateur, sans compte ni installation. Quiconque le possède voit votre position.</p>
      {isLocalHost(publicHost()) && (
        <p role="note" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          Cette application tourne à l’adresse locale {new URL(url).host} : un autre appareil ne pourra pas ouvrir le lien. Hébergez l’application pour que le suivi fonctionne.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void copy()} className={BUTTON}>
          <Link2 className="size-4" aria-hidden="true" />
          Copier le lien
        </button>
        {typeof navigator.share === 'function' && (
          <button
            type="button"
            onClick={() => {
              void navigator.share({ title: 'Suivi en direct', text, url }).catch(() => {});
            }}
            className={BUTTON}
          >
            <Share2 className="size-4" aria-hidden="true" />
            Partager…
          </button>
        )}
        <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`} target="_blank" rel="noopener noreferrer" className={BUTTON}>
          <MessageCircle className="size-4" aria-hidden="true" />
          WhatsApp
        </a>
        <a href={`sms:?&body=${encodeURIComponent(`${text} ${url}`)}`} className={BUTTON}>
          <MessageSquareText className="size-4" aria-hidden="true" />
          SMS
        </a>
        <button type="button" aria-expanded={showQr} onClick={() => setShowQr((v) => !v)} className={`${BUTTON} col-span-2`}>
          <QrCode className="size-4" aria-hidden="true" />
          {showQr ? 'Masquer le QR code' : 'Afficher le QR code'}
        </button>
      </div>
      {showQr && (
        <div className="flex justify-center">
          <QrCodeImage text={url} label="QR code du lien de suivi en direct" />
        </div>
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
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl bg-surface-2 p-3">
        <span aria-hidden="true" className={`mt-1.5 size-3 shrink-0 rounded-full ${gpsBlocked || status === 'error' ? 'bg-danger' : 'animate-pulse bg-emerald-400'}`} />
        <div className="min-w-0">
          <p className="font-semibold">Partage en direct actif</p>
          <p className="text-sm text-muted">{detail}</p>
        </div>
      </div>
      <p className="text-xs text-muted">Gardez Groad ouvert, écran allumé (il reste allumé tant que le partage est actif) : un site web ne peut pas envoyer la position une fois l’écran verrouillé.</p>
      {session.withRoute && (
        <p className="text-xs text-muted">
          Vos proches voient votre avancement sur le parcours et l’heure d’arrivée estimée
          {session.stopOnArrival ? ', et le partage s’arrête tout seul quand vous arrivez.' : '.'}
        </p>
      )}
      <LinkBlock id={session.id} name={session.name} withRoute={session.withRoute} />
      <button type="button" onClick={() => void stopLive()} className={`${BUTTON} w-full font-semibold text-danger`}>
        <Square className="size-4 fill-current" aria-hidden="true" />
        Arrêter le partage
      </button>
    </div>
  );
}

function Start() {
  const starting = useLiveStore((s) => s.status === 'starting');
  const error = useLiveStore((s) => s.error);
  const navName = useNavStore((s) => (s.status === 'running' && s.path ? s.name : null));
  const [name, setName] = useState(() => (useNavStore.getState().status === 'running' ? useNavStore.getState().name : ''));
  const [withRoute, setWithRoute] = useState(true);
  const [stopOnArrival, setStopOnArrival] = useState(true);

  return (
    <div className="space-y-4">
      <p className="text-sm">Une personne qui a votre lien voit votre position sur une carte, en direct, dans son navigateur : sans compte et sans application.</p>
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
        <li>Votre position est envoyée au service de suivi toutes les 10 secondes en roulant (30 secondes à l’arrêt), tant que le partage est actif.</li>
        <li>Elle est effacée du serveur dès que vous arrêtez, et au plus tard 12 heures après la dernière mise à jour.</li>
        <li>Seuls le nom, la position et, si vous le souhaitez, le tracé suivi sont transmis. Rien d’autre de votre profil.</li>
      </ul>
      {navName === null && <p className="text-xs text-muted">Pour que vos proches voient aussi votre avancement et l’heure d’arrivée estimée, lancez d’abord une navigation (« Naviguer » ou un parcours).</p>}
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Nom affiché (facultatif)</span>
        <input type="text" value={name} maxLength={NAME_MAX} placeholder="Ex. Tour du Jura" onChange={(e) => setName(e.target.value)} className={FIELD} />
      </label>
      {navName !== null && <Switch checked={withRoute} onChange={setWithRoute} label="Partager aussi le tracé" description={`Le parcours suivi (${navName}) apparaît sur la carte de la personne qui vous suit, avec votre avancement et l’heure d’arrivée estimée.`} />}
      {navName !== null && withRoute && <Switch checked={stopOnArrival} onChange={setStopOnArrival} label="Arrêter le partage à mon arrivée" description="Vos proches voient que vous êtes arrivé, puis votre position n’est plus partagée." />}
      {error && (
        <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={starting}
        onClick={() => void startLive({ name, withRoute: navName !== null && withRoute, stopOnArrival })}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
      >
        <Radio className="size-5" aria-hidden="true" />
        {starting ? 'Démarrage…' : 'Démarrer le partage en direct'}
      </button>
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
