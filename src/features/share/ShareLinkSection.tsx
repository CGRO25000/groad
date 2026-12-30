import { Link2, MessageCircle, MessageSquareText, QrCode, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useToastStore } from '@/components/toastStore';
import { publicHost, publicLink } from '@/features/cloud/config';
import type { Route } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import { formatDistance } from '@/lib/format';
import { fitShared, LINK_MAX_CHARS, QR_MAX_CHARS, shareUrl } from './shareLink';

const BUTTON =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

// Adresse de l'application sans fragment : c'est elle qui ouvrira le parcours chez le destinataire.
export const appUrl = () => `${publicLink().origin}${publicLink().base}`;

export const isLocalHost = (host: string) =>
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || host.endsWith('.local') || host === '[::1]';

export function QrCodeImage({ text, label = 'QR code du parcours' }: { text: string; label?: string }) {
  const [svg, setSvg] = useState<{ size: number; path: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const qr = qrcode(0, 'L');
      qr.addData(text);
      qr.make();
      const size = qr.getModuleCount();
      let path = '';
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!qr.isDark(y, x)) continue;
          let end = x;
          while (end + 1 < size && qr.isDark(y, end + 1)) end++;
          path += `M${x} ${y}h${end - x + 1}v1h-${end - x + 1}z`;
          x = end;
        }
      }
      if (alive) setSvg({ size, path });
    });
    return () => {
      alive = false;
    };
  }, [text]);
  if (!svg) return <div className="aspect-square w-full max-w-[20rem] rounded-2xl bg-surface-2" aria-hidden="true" />;
  const view = svg.size + 8;
  return (
    <svg
      viewBox={`0 0 ${view} ${view}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className="aspect-square w-full max-w-[20rem] rounded-2xl"
    >
      <rect width={view} height={view} fill="#fff" />
      <path d={svg.path} fill="#000" transform="translate(4 4)" />
    </svg>
  );
}

// Partage d'un parcours par lien ou QR code : le tracé simplifié est dans le lien lui-même, aucun serveur ne le reçoit.
export function ShareLinkSection({ route }: { route: Route }) {
  const [showQr, setShowQr] = useState(false);
  const share = useMemo(() => {
    const coords = routePath(route);
    if (coords.length < 2) return null;
    const source = { name: route.name, activity: route.activity, coords };
    return { link: fitShared(source, LINK_MAX_CHARS), qr: fitShared(source, QR_MAX_CHARS) };
  }, [route]);
  if (!share) return null;

  const base = appUrl();
  const url = shareUrl(base, share.link.payload);
  const qrUrl = shareUrl(base, share.qr.payload);
  const text = `${route.name} — parcours Groad`;
  const local = isLocalHost(publicHost());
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
      <p className="text-sm font-medium">Lien ou QR code</p>
      <p className="text-xs text-muted">
        Le tracé simplifié ({share.link.points} points, écart jusqu'à {formatDistance(share.link.toleranceM)}) est contenu dans le lien : aucun serveur ne le reçoit. Notes, photos, points d'intérêt et horaires ne sont pas inclus. Le destinataire ouvre le lien dans son navigateur et confirme l'import.
      </p>
      {local && (
        <p role="note" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          Cette application tourne à l'adresse locale {location.host} : un autre appareil ne pourra pas ouvrir le lien. Hébergez l'application pour que le partage fonctionne.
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
              void navigator.share({ title: route.name, text, url }).catch(() => {});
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
        <div className="space-y-1.5">
          <QrCodeImage text={qrUrl} />
          <p className="text-xs text-muted">
            À scanner avec l'appareil photo du destinataire. Pour rester lisible, le QR code est plus simplifié ({share.qr.points} points, écart jusqu'à {formatDistance(share.qr.toleranceM)}).
          </p>
        </div>
      )}
      <p className="text-xs text-muted">WhatsApp et SMS ouvrent l'application correspondante : le lien n'est transmis que si vous envoyez le message.</p>
    </div>
  );
}
