import { CalendarPlus, FileArchive, FileDown, FileJson, Images, Link2, Mail, MessageCircle, Share2, TextQuote } from 'lucide-react';
import { useMemo } from 'react';
import { ShareMenu, type ShareGroup, type ShareItem } from '@/components/ShareMenu';
import { useToastStore } from '@/components/toastStore';
import { publicHost } from '@/features/cloud/config';
import { canShare, canShareAll, downloadFile, shareAll, shareFile, type ExportFile } from '@/features/exchange/exchangeActions';
import { fileSlug } from '@/features/exchange/gpx';
import { useMarksStore } from '@/features/marks/marksStore';
import { DocumentPreview } from '@/features/roadbook/RoadbookSection';
import { appUrl, isLocalHost } from '@/features/share/ShareLinkSection';
import { formatBytes, formatDistance } from '@/lib/format';
import { tripToFile } from './tripFile';
import { tripGpx, tripRoadbook } from './tripExport';
import { fitTripLink, sharedTripOf, TRIP_LINK_MAX_CHARS, tripLinkUrl } from './tripLink';
import { photoFiles, photosZip } from './tripPhotos';
import { TripPhotoGrid } from './TripPhotoGrid';
import { tripIcs, tripSummaryText } from './tripShare';
import { Block } from './tripUi';
import type { TripData } from './useTripData';
import { useTripPhotos } from './useTripPhotos';

const toast = (kind: 'info' | 'success' | 'error', message: string) => useToastStore.getState().push({ kind, message });

async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast('success', done);
  } catch {
    toast('error', 'Copie impossible sur cet appareil : utilisez Partager ou enregistrez un fichier.');
  }
}

// Partage d'un voyage : un seul bouton ; la fenêtre range résumé en texte, lien contenant les tracés, fichiers (Groad complet, GPX, agenda). Le road book se prévisualise et s'imprime en dessous.
export function TripShareTab({ data }: { data: TripData }) {
  const { trip, plan, summary, routes } = data;
  const stages = plan.stages.filter((s) => s.route);
  const text = useMemo(() => tripSummaryText(trip, plan, summary), [trip, plan, summary]);
  const link = useMemo(() => fitTripLink(sharedTripOf(trip, plan), TRIP_LINK_MAX_CHARS), [trip, plan]);
  const ics = useMemo(() => tripIcs(trip, plan), [trip, plan]);
  const photos = useTripPhotos(trip, routes);

  if (stages.length === 0) return <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">Ajoutez des étapes avant de partager le voyage.</p>;

  const url = tripLinkUrl(appUrl(), link.payload);
  const local = isLocalHost(publicHost());
  const groad = (): ExportFile => ({ name: `${fileSlug(trip.name)}.groad.json`, mime: 'application/json', content: tripToFile(trip, routes) });
  const canNativeShare = typeof navigator.share === 'function';
  const canShareFile = canShare({ name: 'voyage.groad.json', mime: 'application/json', content: '{}' });

  const summary_: ShareItem[] = [];
  if (canNativeShare) summary_.push({ id: 'share-summary', label: 'Partager…', hint: 'Résumé du voyage, par la messagerie de votre choix', icon: Share2, onSelect: () => void navigator.share({ title: trip.name, text }).catch(() => {}) });
  summary_.push(
    { id: 'copy-summary', label: 'Copier le résumé', hint: 'Dates, étapes, horaires, hébergements et notes en texte', icon: TextQuote, onSelect: () => copy(text, 'Résumé copié.') },
    { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, href: `https://wa.me/?text=${encodeURIComponent(text)}` },
    { id: 'mail', label: 'E-mail', icon: Mail, href: `mailto:?subject=${encodeURIComponent(trip.name)}&body=${encodeURIComponent(text)}` },
  );

  const linkItems: ShareItem[] = link.fits
    ? [
        { id: 'copy-link', label: 'Copier le lien', hint: `Tracés simplifiés des ${stages.length} étapes (écart jusqu'à ${formatDistance(link.toleranceM)}), sans serveur`, icon: Link2, onSelect: () => copy(url, 'Lien du voyage copié.') },
        ...(canNativeShare ? [{ id: 'share-link', label: 'Partager le lien…', icon: Share2, onSelect: () => void navigator.share({ title: trip.name, text: `${trip.name} — voyage Groad`, url }).catch(() => {}) }] : []),
        { id: 'whatsapp-link', label: 'Lien par WhatsApp', icon: MessageCircle, href: `https://wa.me/?text=${encodeURIComponent(`${trip.name} — voyage Groad\n${url}`)}` },
      ]
    : [];

  const photoItems: ShareItem[] = [];
  if (photos.length > 0) {
    const files = photoFiles(photos);
    const total = photos.reduce((sum, p) => sum + p.photo.blob.size, 0);
    const count = `${photos.length} photo${photos.length > 1 ? 's' : ''}`;
    if (canShareAll(files)) photoItems.push({ id: 'share-photos', label: `Envoyer les ${count}…`, hint: 'Directement par la messagerie de votre choix', icon: Images, onSelect: () => void shareAll(files, trip.name) });
    photoItems.push({ id: 'photos-zip', label: 'Photos du voyage (.zip)', hint: `${count} · ${formatBytes(total)}, jour par jour`, icon: FileArchive, onSelect: async () => downloadFile(await photosZip(photos, trip.name)) });
  }

  const groups: ShareGroup[] = [
    { title: 'Envoyer', items: summary_ },
    { title: 'Lien du voyage', items: linkItems },
    {
      title: 'Fichier',
      items: [
        { id: 'groad', label: 'Fichier Groad', hint: 'Tout le voyage : étapes, notes, budget, préparatifs (sans progression ni traces)', icon: FileJson, onSelect: () => downloadFile(groad()) },
        ...(canShareFile ? [{ id: 'share-groad', label: 'Envoyer le fichier Groad…', icon: Share2, onSelect: () => void shareFile(groad(), trip.name) }] : []),
        { id: 'gpx', label: 'GPX du voyage', hint: 'Pour un GPS ou une application de cartes', icon: FileDown, onSelect: () => downloadFile(tripGpx(trip, plan)) },
        { id: 'ics', label: 'Agenda (.ics)', hint: ics ? 'Une entrée par jour' : 'Indiquez d\u2019abord le premier jour (Réglages)', icon: CalendarPlus, disabled: !ics, onSelect: () => { if (ics) downloadFile(ics); } },
      ],
    },
    { title: 'Photos', items: photoItems },
  ];

  const note = (
    <>
      {!link.fits && (
        <p role="note" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          Ce voyage est trop long pour tenir dans un lien : préférez le fichier Groad.
        </p>
      )}
      {link.fits && link.payload.length > 2500 && (
        <p role="note" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          Lien long ({link.payload.length} caractères) : il passe par une messagerie, mais pas toujours par un SMS.
        </p>
      )}
      {local && (
        <p role="note" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          Adresse locale ({location.host}) : un autre appareil n’ouvrira pas le lien tant que l’application n’est pas hébergée.
        </p>
      )}
    </>
  );

  return (
    <div className="space-y-5">
      <ShareMenu title={trip.name} groups={groups} note={note} />
      {photos.length > 0 && (
        <Block title={`Photos du voyage (${photos.length})`}>
          <TripPhotoGrid photos={photos} />
        </Block>
      )}
      <Block title="Road book">
        <DocumentPreview title={`Road book — ${trip.name}`} openLabel="Road book du voyage" version={plan} build={() => tripRoadbook(trip, plan, useMarksStore.getState().marks)} />
      </Block>
    </div>
  );
}
