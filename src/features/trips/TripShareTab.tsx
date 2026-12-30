import { CalendarPlus, FileDown, FileJson, Link2, Mail, MapPinned, MessageCircle, Share2, TextQuote } from 'lucide-react';
import { useMemo } from 'react';
import { useToastStore } from '@/components/toastStore';
import { publicHost } from '@/features/cloud/config';
import { canShare, downloadFile, shareFile, type ExportFile } from '@/features/exchange/exchangeActions';
import { fileSlug } from '@/features/exchange/gpx';
import { useMarksStore } from '@/features/marks/marksStore';
import { DocumentPreview } from '@/features/roadbook/RoadbookSection';
import { appUrl, isLocalHost } from '@/features/share/ShareLinkSection';
import { formatDistance } from '@/lib/format';
import { tripToFile } from './tripFile';
import { tripGpx, tripRoadbook } from './tripExport';
import { fitTripLink, sharedTripOf, TRIP_LINK_MAX_CHARS, tripLinkUrl } from './tripLink';
import { tripIcs, tripSummaryText } from './tripShare';
import { BUTTON, Block } from './tripUi';
import type { TripData } from './useTripData';

const toast = (kind: 'info' | 'success' | 'error', message: string) => useToastStore.getState().push({ kind, message });

async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast('success', done);
  } catch {
    toast('error', 'Copie impossible sur cet appareil : utilisez Partager ou enregistrez un fichier.');
  }
}

function ExternalLink({ href, icon: Icon, children }: { href: string; icon: typeof Mail; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={BUTTON}>
      <Icon className="size-4" aria-hidden="true" />
      {children}
    </a>
  );
}

// Partage d'un voyage : résumé en texte, lien contenant les tracés, fichier Groad complet, GPX, agenda et road book.
export function TripShareTab({ data }: { data: TripData }) {
  const { trip, plan, summary, routes } = data;
  const stages = plan.stages.filter((s) => s.route);
  const text = useMemo(() => tripSummaryText(trip, plan, summary), [trip, plan, summary]);
  const link = useMemo(() => fitTripLink(sharedTripOf(trip, plan), TRIP_LINK_MAX_CHARS), [trip, plan]);
  const ics = useMemo(() => tripIcs(trip, plan), [trip, plan]);

  if (stages.length === 0) return <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">Ajoutez des étapes avant de partager le voyage.</p>;

  const url = tripLinkUrl(appUrl(), link.payload);
  const local = isLocalHost(publicHost());
  const groad = (): ExportFile => ({ name: `${fileSlug(trip.name)}.groad.json`, mime: 'application/json', content: tripToFile(trip, routes) });
  const canShareFile = canShare({ name: 'voyage.groad.json', mime: 'application/json', content: '{}' });

  return (
    <div className="space-y-5">
      <Block title="Résumé à envoyer">
        <p className="text-xs text-muted">Dates, étapes, horaires, hébergements et notes en texte simple, à coller dans un message.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => void copy(text, 'Résumé copié.')} className={BUTTON}>
            <TextQuote className="size-4" aria-hidden="true" />
            Copier le résumé
          </button>
          {typeof navigator.share === 'function' && (
            <button type="button" onClick={() => void navigator.share({ title: trip.name, text }).catch(() => {})} className={BUTTON}>
              <Share2 className="size-4" aria-hidden="true" />
              Partager…
            </button>
          )}
          <ExternalLink href={`https://wa.me/?text=${encodeURIComponent(text)}`} icon={MessageCircle}>
            WhatsApp
          </ExternalLink>
          <a href={`mailto:?subject=${encodeURIComponent(trip.name)}&body=${encodeURIComponent(text)}`} className={BUTTON}>
            <Mail className="size-4" aria-hidden="true" />
            E-mail
          </a>
        </div>
      </Block>

      <Block title="Lien du voyage">
        <p className="text-xs text-muted">
          Les tracés simplifiés des {stages.length} étapes ({link.points} points, écart jusqu’à {formatDistance(link.toleranceM)}), les dates, la durée visée et les jours de repos sont dans le lien : aucun serveur ne les reçoit. Notes, hébergements, budget et préparatifs passent par le fichier Groad ci-dessous. Le destinataire ouvre le lien et confirme l’import.
        </p>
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
            Cette application tourne à l’adresse locale {location.host} : un autre appareil ne pourra pas ouvrir le lien. Hébergez l’application pour que le partage fonctionne.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={!link.fits} onClick={() => void copy(url, 'Lien du voyage copié.')} className={BUTTON}>
            <Link2 className="size-4" aria-hidden="true" />
            Copier le lien
          </button>
          {typeof navigator.share === 'function' && (
            <button type="button" disabled={!link.fits} onClick={() => void navigator.share({ title: trip.name, text: `${trip.name} — voyage Groad`, url }).catch(() => {})} className={BUTTON}>
              <Share2 className="size-4" aria-hidden="true" />
              Partager le lien…
            </button>
          )}
          {link.fits && (
            <ExternalLink href={`https://wa.me/?text=${encodeURIComponent(`${trip.name} — voyage Groad\n${url}`)}`} icon={MessageCircle}>
              Lien par WhatsApp
            </ExternalLink>
          )}
        </div>
      </Block>

      <Block title="Fichiers">
        <div className="space-y-2">
          <div className="space-y-1.5 rounded-2xl bg-surface-2 p-3">
            <p className="text-sm font-medium">Fichier Groad complet</p>
            <p className="text-xs text-muted">Tout le voyage : parcours des étapes, réglages, notes, hébergements, budget et préparatifs. Sans votre progression ni vos traces. Le destinataire l’ouvre avec « Importer » dans Voyages.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => downloadFile(groad())} className={`${BUTTON} bg-surface`}>
                <FileJson className="size-4" aria-hidden="true" />
                Enregistrer
              </button>
              {canShareFile && (
                <button type="button" onClick={() => void shareFile(groad(), trip.name)} className={`${BUTTON} bg-surface`}>
                  <Share2 className="size-4" aria-hidden="true" />
                  Partager le fichier
                </button>
              )}
            </div>
          </div>
          <button type="button" onClick={() => downloadFile(tripGpx(trip, plan))} className={`${BUTTON} w-full`}>
            <FileDown className="size-4" aria-hidden="true" />
            Enregistrer le GPX du voyage
          </button>
          {ics ? (
            <button type="button" onClick={() => downloadFile(ics)} className={`${BUTTON} w-full`}>
              <CalendarPlus className="size-4" aria-hidden="true" />
              Ajouter à mon agenda (.ics)
            </button>
          ) : (
            <p className="flex items-center gap-2 text-xs text-muted">
              <MapPinned className="size-4 shrink-0" aria-hidden="true" />
              Indiquez le premier jour (Réglages) pour exporter le voyage vers votre agenda.
            </p>
          )}
          <DocumentPreview title={`Road book — ${trip.name}`} openLabel="Road book du voyage" version={plan} build={() => tripRoadbook(trip, plan, useMarksStore.getState().marks)} />
        </div>
      </Block>
    </div>
  );
}
