import { Download, ExternalLink, FileUp, Link2, MessageCircle, MessageSquareText, QrCode, ScanLine, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ShareMenu, type ShareGroup, type ShareItem } from '@/components/ShareMenu';
import { useToastStore } from '@/components/toastStore';
import { qrScanSupported } from '@/features/share/qrScan';
import { useScanStore } from '@/features/share/scanStore';
import { QrCodeImage, routeShareLink } from '@/features/share/ShareLinkSection';
import { formatDistance } from '@/lib/format';
import { canShare, downloadFile, exportFile, shareFile, type ExportFormat } from './exchangeActions';
import { openFile } from './importFlow';
import type { Shared } from './groadFile';

const BUTTON =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

const FORMATS: { id: ExportFormat; title: string; help: string }[] = [
  { id: 'gpx', title: 'Fichier GPX', help: 'OsmAnd, Organic Maps, Komoot, Garmin… (pas Google Maps)' },
  { id: 'fit', title: 'Fichier FIT', help: 'Garmin, Wahoo, Strava : course à suivre ou activité' },
  { id: 'groad', title: 'Fichier Groad', help: 'À rouvrir avec « Importer » dans Mes parcours' },
];

// Un parcours ou une trace vide ne produit pas de fichier FIT : le format est alors simplement absent.
function safeExport(item: Shared, format: ExportFormat) {
  try {
    return exportFile(item, format);
  } catch {
    return null;
  }
}

const toast = (kind: 'success' | 'error', message: string) => useToastStore.getState().push({ kind, message });

// Un seul bouton pour envoyer ou exporter un parcours ou une trace : lien, QR code, fichiers (GPX, FIT, Groad) et services en ligne. Aucun serveur n'intervient.
export function ExportSection({ item }: { item: Shared }) {
  const title = item.kind === 'route' ? item.route.name : item.track.name;
  const files = useMemo(
    () => FORMATS.flatMap((format) => {
      const file = safeExport(item, format.id);
      return file ? [{ ...format, file }] : [];
    }),
    [item],
  );
  const link = useMemo(() => (item.kind === 'route' ? routeShareLink(item.route) : null), [item]);
  const gpx = files.find((f) => f.id === 'gpx')?.file;

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('success', done);
    } catch {
      toast('error', 'Copie impossible : utilisez Partager ou le QR code.');
    }
  };

  const send: ShareItem[] = [];
  if (link && typeof navigator.share === 'function') {
    send.push({ id: 'share', label: 'Partager…', hint: 'Lien du parcours, par la messagerie de votre choix', icon: Share2, onSelect: () => void navigator.share({ title, text: link.text, url: link.url }).catch(() => {}) });
  } else if (gpx && canShare(gpx)) {
    send.push({ id: 'share', label: 'Partager…', hint: 'Fichier GPX, par la messagerie de votre choix', icon: Share2, onSelect: () => void shareFile(gpx, title) });
  }
  if (link) {
    send.push(
      { id: 'copy', label: 'Copier le lien', hint: `Tracé simplifié (${link.points} points, écart jusqu'à ${formatDistance(link.toleranceM)}), sans serveur`, icon: Link2, onSelect: () => copy(link.url, 'Lien copié.') },
      { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, href: `https://wa.me/?text=${encodeURIComponent(`${link.text}\n${link.url}`)}` },
      { id: 'sms', label: 'SMS', icon: MessageSquareText, href: `sms:?&body=${encodeURIComponent(`${link.text} ${link.url}`)}` },
      {
        id: 'qr',
        label: 'QR code',
        hint: 'À scanner avec l\u2019appareil photo du destinataire',
        icon: QrCode,
        detail: (
          <>
            <div className="flex justify-center">
              <QrCodeImage text={link.qrUrl} />
            </div>
            <p className="text-xs text-muted">Pour rester lisible, le QR code est plus simplifié ({link.qrPoints} points, écart jusqu'à {formatDistance(link.qrToleranceM)}).</p>
          </>
        ),
      },
    );
  }

  const groups: ShareGroup[] = [
    { title: 'Envoyer', items: send },
    { title: 'Fichier', items: files.map(({ id, title: label, help, file }) => ({ id, label, hint: help, icon: Download, onSelect: () => downloadFile(file) })) },
    {
      title: 'Service en ligne',
      items: [
        ...(item.kind === 'track' ? [{ id: 'strava', label: 'Strava', hint: 'Enregistrez d\u2019abord le fichier, puis choisissez-le sur le site', icon: ExternalLink, href: 'https://www.strava.com/upload/select' }] : []),
        { id: 'garmin', label: 'Garmin Connect', hint: 'Enregistrez d\u2019abord le fichier, puis choisissez-le sur le site', icon: ExternalLink, href: 'https://connect.garmin.com/modern/import-data' },
      ],
    },
  ];

  return (
    <ShareMenu
      title={title}
      groups={groups}
      note={
        link?.local ? (
          <p role="note" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
            Adresse locale ({location.host}) : un autre appareil n'ouvrira pas le lien tant que l'application n'est pas hébergée.
          </p>
        ) : undefined
      }
    />
  );
}

// Ouvre un fichier GPX, KML ou Groad.
export function ImportButton() {
  const ref = useRef<HTMLInputElement>(null);
  const [canScan, setCanScan] = useState(false);
  useEffect(() => {
    let alive = true;
    void qrScanSupported().then((ok) => alive && setCanScan(ok));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="flex gap-2">
      <button type="button" onClick={() => ref.current?.click()} className={`${BUTTON} min-w-0 flex-1`}>
        <FileUp className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0">
          Importer un fichier<span className="max-md:sr-only"> (GPX, KML, Groad)</span>
        </span>
      </button>
      {canScan && (
        <button type="button" onClick={() => useScanStore.getState().show()} className={`${BUTTON} min-w-0 flex-1`}>
          <ScanLine className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            Scanner le QR code<span className="max-md:sr-only"> d'un parcours</span>
          </span>
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept=".gpx,.kml,.json,.gz,application/gpx+xml,application/vnd.google-earth.kml+xml,application/json,application/gzip"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void openFile(file);
        }}
      />
    </div>
  );
}
