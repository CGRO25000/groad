import { Copy, FileUp, Link2, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useToastStore } from '@/components/toastStore';
import { openFile } from '@/features/exchange/importFlow';
import { useRoutesStore } from '@/features/routes/routesStore';
import { formatDistance } from '@/lib/format';
import { planTrip } from './plan';
import { openPastedLink } from './tripImport';
import { deleteTrip } from './tripDelete';
import { TripBadge } from './tripSymbols';
import { currentStageIndex, launchTrip } from './tripRun';
import { useTripRunStore } from './tripRunStore';
import { dayLabel } from './tripExport';
import { sortTrips } from './tripEdit';
import { useTripsStore } from './tripsStore';
import { BUTTON, FIELD, ICON, ON, PRIMARY } from './tripUi';
import { STATUS_LABEL, statusOf, type TripStatus } from './types';

const BADGE: Record<TripStatus, string> = {
  running: 'bg-accent text-accent-fg',
  planned: 'bg-surface text-fg ring-1 ring-line',
  draft: 'bg-surface text-muted ring-1 ring-line',
  done: 'bg-emerald-700 text-white',
};

// Liste des voyages : création, import d'un fichier ou d'un lien reçu, et reprise du voyage en cours.
export function TripsList({ onOpen }: { onOpen: (id: string) => void }) {
  const trips = useTripsStore((s) => s.trips);
  const loaded = useTripsStore((s) => s.loaded);
  const routes = useRoutesStore((s) => s.routes);
  const runId = useTripRunStore((s) => s.tripId);
  const [name, setName] = useState('');
  const [pasting, setPasting] = useState(false);
  const [link, setLink] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void useTripsStore.getState().load();
    if (!useRoutesStore.getState().loaded) void useRoutesStore.getState().load();
  }, []);

  const rows = useMemo(() => sortTrips(trips).map((trip) => ({ trip, plan: planTrip(trip, routes) })), [trips, routes]);
  const existing = useMemo(() => new Set(routes.map((r) => r.id)), [routes]);

  const create = async () => {
    const id = await useTripsStore.getState().create(name);
    setName('');
    if (id) onOpen(id);
  };

  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <input type="text" value={name} maxLength={80} placeholder="Nom du nouveau voyage" aria-label="Nom du nouveau voyage" onChange={(e) => setName(e.target.value)} className={FIELD} />
        <button type="submit" className={`${PRIMARY} shrink-0`}>
          <Plus className="size-4" aria-hidden="true" />
          Créer
        </button>
      </form>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => fileInput.current?.click()} className={BUTTON}>
          <FileUp className="size-4" aria-hidden="true" />
          Importer un fichier
        </button>
        <button type="button" aria-expanded={pasting} onClick={() => setPasting((v) => !v)} className={`${BUTTON} ${pasting ? ON : ''}`}>
          <Link2 className="size-4" aria-hidden="true" />
          Ouvrir un lien
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void openFile(file);
          }}
        />
      </div>
      {pasting && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (openPastedLink(link)) {
              setLink('');
              setPasting(false);
            } else {
              useToastStore.getState().push({ kind: 'error', message: 'Ce texte n’est pas un lien de voyage Groad.' });
            }
          }}
        >
          <input type="text" value={link} placeholder="Collez le lien reçu" aria-label="Lien de voyage reçu" autoComplete="off" spellCheck={false} onChange={(e) => setLink(e.target.value)} className={FIELD} />
          <button type="submit" disabled={!link.trim()} className={`${PRIMARY} shrink-0`}>
            Ouvrir
          </button>
        </form>
      )}

      {!loaded ? (
        <p className="text-sm text-muted">Chargement…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">Aucun voyage. Créez-en un, puis ajoutez les parcours à enchaîner jour après jour : dates, horaires, hébergements, budget, statistiques, partage et lancement de chaque étape sont réunis ici.</p>
      ) : (
        <ul className="space-y-2" aria-label="Voyages">
          {rows.map(({ trip, plan }) => {
            const status = statusOf(trip);
            const next = currentStageIndex(trip, existing);
            const launchText = status === 'running' && next !== null ? `Continuer : jour ${next + 1}` : 'Lancer';
            const stages = plan.stages.filter((s) => s.route).length;
            const done = plan.stages.filter((s) => s.done).length;
            const first = trip.startDate ? dayLabel(new Date(`${trip.startDate}T12:00:00`)) : null;
            return (
              <li key={trip.id} className={`space-y-2 rounded-2xl bg-surface-2 p-3 ${runId === trip.id ? 'ring-2 ring-accent' : ''}`}>
                <button type="button" onClick={() => onOpen(trip.id)} className="block w-full rounded-xl text-left focus-visible:outline-2 focus-visible:outline-accent">
                  <span className="flex items-start gap-2">
                    <TripBadge trip={trip} />
                    <span className="min-w-0 flex-1 font-medium break-words">{trip.name}</span>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${BADGE[status]}`}>{STATUS_LABEL[status]}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">
                    {stages} étape{stages > 1 ? 's' : ''}
                    {stages > 0 && ` · ${formatDistance(plan.distanceM)}`}
                    {first && ` · dès le ${first}`}
                    {status === 'running' && stages > 0 && ` · ${done}/${stages} faites`}
                  </span>
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={stages === 0 || status === 'done' || next === null}
                    onClick={() => void launchTrip(trip.id)}
                    aria-label={`${launchText} (${trip.name})`}
                    className={`${PRIMARY} flex-1`}
                  >
                    <Play className="size-4 fill-current" aria-hidden="true" />
                    {launchText}
                  </button>
                  <button
                    type="button"
                    aria-label={`Dupliquer ${trip.name}`}
                    onClick={() =>
                      void useTripsStore
                        .getState()
                        .duplicate(trip.id)
                        .then((id) => id && useToastStore.getState().push({ kind: 'success', message: 'Voyage dupliqué.' }))
                    }
                    className={`${ICON} bg-surface`}
                  >
                    <Copy className="size-4" aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`Supprimer ${trip.name}`} title="Supprimer le voyage" onClick={() => void deleteTrip(trip)} className={`${ICON} bg-surface text-danger`}>
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
