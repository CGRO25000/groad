import { FileUp, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useToastStore } from '@/components/toastStore';
import { useDialogKeys } from '@/components/useDialogKeys';
import { activeVehicle, useGarageStore } from '@/features/garage/garageStore';
import { showTrack } from '@/features/recording/recorder';
import { useTracksStore } from '@/features/recording/tracksStore';
import { computeTrackStats } from '@/features/recording/stats';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { pathLengthM } from '@/features/routes/geometry';
import { showRoute } from '@/features/routes/routeActions';
import { newId, useRoutesStore } from '@/features/routes/routesStore';
import { ACTIVITY_ORDER, type Activity } from '@/features/routes/types';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { formatDistance } from '@/lib/format';
import { guessActivity, toRoute, toTrack } from './geoImport';
import { useImportStore } from './importStore';

interface Item {
  key: string;
  name: string;
  distanceM: number;
  timed: boolean;
}

// Confirmation d'un import GPX/KML : éléments trouvés, véhicule, puis ajout à Mes parcours ou aux traces.
export default function ImportReview() {
  const pending = useImportStore((s) => s.pending);
  const closeDialog = useImportStore((s) => s.close);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogKeys(closeDialog, closeRef);
  const vehicle = useGarageStore(activeVehicle);
  const fallback = useSettingsStore((s) => s.defaultActivity);

  const items = useMemo<Item[]>(() => {
    if (!pending) return [];
    const { tracks, lines } = pending.parsed;
    return [
      ...tracks.map((t, i) => ({ key: `t${i}`, name: t.name, distanceM: computeTrackStats(t.points, t.breaks).distanceM, timed: true })),
      ...lines.map((l, i) => ({ key: `l${i}`, name: l.name, distanceM: pathLengthM(l.coords), timed: false })),
    ];
  }, [pending]);

  const guess = pending ? guessActivity(pending.parsed.tracks[0]?.kind ?? pending.parsed.lines[0]?.kind) : undefined;
  const [activity, setActivity] = useState<Activity | null>(null);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  if (!pending) return null;
  const chosen = activity ?? guess ?? vehicle?.activity ?? fallback;
  const selected = items.filter((i) => !skipped.has(i.key));
  const close = () => useImportStore.getState().close();

  const run = async () => {
    setBusy(true);
    const now = Date.now();
    let imported = 0;
    let shown: (() => void) | null = null;
    for (const item of selected) {
      const index = Number(item.key.slice(1));
      if (item.key[0] === 't') {
        const track = toTrack(pending.parsed.tracks[index], chosen, newId, now);
        if (await useTracksStore.getState().save(track)) {
          imported++;
          shown = () => showTrack(track);
        }
      } else {
        const route = toRoute(pending.parsed.lines[index], pending.parsed.waypoints, chosen, newId, now);
        if (await useRoutesStore.getState().save(route)) {
          imported++;
          shown = () => showRoute(route);
        }
      }
    }
    setBusy(false);
    close();
    if (imported > 0) {
      useToastStore.getState().push({ kind: 'success', message: imported === 1 ? 'Élément importé.' : `${imported} éléments importés.` });
      shown?.();
    }
  };

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label="Importer un parcours"
      className="animate-sheet fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line md:inset-x-auto md:top-1/2 md:left-1/2 md:w-[26rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl"
    >
      <header className="flex items-center gap-3 px-5 pt-4 pb-2">
        <FileUp className="size-5 shrink-0 text-accent" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{pending.fileName}</h2>
        <button type="button" ref={closeRef} aria-label="Annuler l'import" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pb-3">
        <ul className="space-y-1.5" aria-label="Éléments du fichier">
          {items.map((item) => (
            <li key={item.key}>
              <label className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2">
                <input
                  type="checkbox"
                  checked={!skipped.has(item.key)}
                  onChange={(e) =>
                    setSkipped((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.delete(item.key);
                      else next.add(item.key);
                      return next;
                    })
                  }
                  className="size-5 shrink-0 accent-[var(--color-accent)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.name}</span>
                  <span className="block text-xs text-muted">
                    {formatDistance(item.distanceM)} · {item.timed ? 'trace avec horaires (traces enregistrées)' : 'parcours (sans horaires)'}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>

        <div>
          <div className="mb-1.5 text-xs font-semibold tracking-wider text-muted uppercase">Véhicule</div>
          <div role="radiogroup" aria-label="Véhicule" className="flex flex-wrap gap-2">
            {ACTIVITY_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={chosen === id}
                onClick={() => setActivity(id)}
                className={`min-h-11 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${chosen === id ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
              >
                {ACTIVITY_INFO[id].label}
              </button>
            ))}
          </div>
        </div>

        {pending.parsed.waypoints.length > 0 && pending.parsed.lines.length > 0 && (
          <p className="text-xs text-muted">
            {pending.parsed.waypoints.length} point{pending.parsed.waypoints.length > 1 ? 's' : ''} nommé{pending.parsed.waypoints.length > 1 ? 's' : ''} : ceux situés à moins de 3 km d'un parcours importé deviennent ses points d'intérêt.
          </p>
        )}
        {items.some((i) => !i.timed) && (
          <p className="text-xs text-muted">
            Un tracé sans horaires est importé tel quel comme parcours (aucune heure n'est inventée). Pour le recalculer sur les voies, ouvrez-le dans l'éditeur.
          </p>
        )}
      </div>

      <footer className="px-5 pt-1 pb-[calc(var(--safe-bottom)+1rem)]">
        <button
          type="button"
          disabled={busy || selected.length === 0}
          onClick={() => void run()}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-lg font-bold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
        >
          {busy ? 'Import…' : `Importer (${selected.length})`}
        </button>
      </footer>
    </section>
  );
}
