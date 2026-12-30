import { ArrowLeft, BookOpen, Box, ExternalLink, ListChecks, Pencil, Search, Wrench } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useUiStore } from '@/app/uiStore';
import { PanelSection } from '@/components/Panel';
import { useToastStore } from '@/components/toastStore';
import { useTracksStore } from '@/features/recording/tracksStore';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { newId } from '@/features/routes/routesStore';
import { MAX_MAINTENANCE_ITEMS } from '@/features/stats/maintenance';
import { maintenanceViews, type ItemView } from '@/features/stats/maintenanceView';
import { scrollBehavior } from '@/lib/motion';
import { BODY_LABEL } from './catalog';
import { useGarageStore, type Vehicle } from './garageStore';
import { bodyOf, followedItem, itemFromTask, itemsToFollow, manualFor } from './manual';
import { searchTasks } from './manual/search';
import { officialManualLink } from './manual/official';
import { MANUAL_DISCLAIMER, PART_LABEL, hasInterval, type Manual, type ManualTask, type PartId } from './manual/types';
import { TaskCard } from './TaskCard';
import { hotspotsFor } from './view3d/hotspots';
import type { PartMark } from './view3d/Vehicle3D';

// La vue 3D (Three.js) ne se charge qu'à l'ouverture de l'onglet.
const Vehicle3D = lazy(() => import('./view3d/Vehicle3D'));

type Tab = 'vue3d' | 'manuel' | 'rappels';

const TABS: { id: Tab; label: string; icon: typeof Box }[] = [
  { id: 'vue3d', label: 'Vue 3D', icon: Box },
  { id: 'manuel', label: 'Manuel', icon: Search },
  { id: 'rappels', label: 'Rappels', icon: ListChecks },
];

const MARK_RANK: Record<PartMark, number> = { none: 0, ok: 1, soon: 2, overdue: 3 };
const MARK_DOT: Record<PartMark, string> = { none: 'bg-muted', ok: 'bg-emerald-500', soon: 'bg-accent', overdue: 'bg-danger' };
const MARK_TEXT: Record<PartMark, string> = { none: '', ok: 'en ordre', soon: 'bientôt', overdue: 'à faire' };

const CHIP = 'flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';
const FIELD = 'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';
const BUTTON = 'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';

interface Props {
  vehicle: Vehicle;
  onBack: () => void;
  onEdit: () => void;
}

// Fiche d'un véhicule : vue 3D de ses organes à entretenir, manuel d'entretien simplifié avec recherche, rappels.
export function VehicleDetail({ vehicle, onBack, onEdit }: Props) {
  const tracks = useTracksStore((s) => s.tracks);
  const vehicles = useGarageStore((s) => s.vehicles);
  const setMaintenance = useGarageStore((s) => s.setMaintenance);
  const [tab, setTab] = useState<Tab>('vue3d');
  const [selected, setSelected] = useState<PartId | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const cardRef = useRef<HTMLHeadingElement>(null);

  const manual = useMemo(() => manualFor(vehicle), [vehicle]);
  const kind = useMemo(() => bodyOf(vehicle), [vehicle]);
  const views = useMemo(() => maintenanceViews(vehicle, vehicles, tracks, Date.now()), [vehicle, vehicles, tracks]);
  const items = vehicle.maintenance ?? [];
  const canFollow = items.length < MAX_MAINTENANCE_ITEMS;
  const viewByTask = useMemo(() => new Map(views.filter((v) => v.item.taskId).map((v) => [v.item.taskId as string, v] as const)), [views]);

  const spots = useMemo(() => (kind ? hotspotsFor(kind) : {}), [kind]);
  const marks = useMemo(() => {
    const result: Partial<Record<PartId, PartMark>> = {};
    if (!manual) return result;
    for (const task of manual.tasks) {
      if (!spots[task.part]) continue;
      const state: PartMark = viewByTask.get(task.id)?.status.state ?? 'none';
      const current = result[task.part];
      if (current === undefined || MARK_RANK[state] > MARK_RANK[current]) result[task.part] = state;
    }
    return result;
  }, [manual, spots, viewByTask]);
  const markedParts = (Object.keys(marks) as PartId[]).sort((a, b) => MARK_RANK[marks[b] ?? 'none'] - MARK_RANK[marks[a] ?? 'none'] || PART_LABEL[a].localeCompare(PART_LABEL[b], 'fr'));

  useEffect(() => {
    if (selected) cardRef.current?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
  }, [selected]);

  const toggle = (id: string) => setOpen((current) => (current === id ? null : id));
  const choosePart = (part: PartId) => {
    setSelected(part);
    setOpen(manual?.tasks.find((t) => t.part === part)?.id ?? null);
  };

  const follow = (task: ManualTask) => setMaintenance(vehicle.id, [...items, itemFromTask(task, newId(), Date.now())]);
  const done = (view: ItemView) => setMaintenance(vehicle.id, items.map((i) => (i.id === view.item.id ? { ...i, doneAt: Date.now(), baseKm: undefined, baseHours: undefined } : i)));
  const unfollow = (view: ItemView) => setMaintenance(vehicle.id, items.filter((i) => i.id !== view.item.id));
  const followAll = (target: Manual) => {
    const added = itemsToFollow(target, items, Date.now(), newId);
    setMaintenance(vehicle.id, [...items, ...added]);
    useToastStore.getState().push({
      kind: 'success',
      message: added.length > 0 ? `${added.length} rappel${added.length > 1 ? 's' : ''} ajouté${added.length > 1 ? 's' : ''} : le décompte part d’aujourd’hui.` : 'Tous les entretiens du manuel sont déjà suivis.',
    });
  };

  const card = (task: ManualTask) => (
    <TaskCard
      key={task.id}
      task={task}
      expanded={open === task.id}
      onToggle={() => toggle(task.id)}
      view={viewByTask.get(task.id)}
      canFollow={canFollow}
      onFollow={() => follow(task)}
      onDone={() => {
        const view = viewByTask.get(task.id);
        if (view) done(view);
      }}
      onUnfollow={() => {
        const view = viewByTask.get(task.id);
        if (view) unfollow(view);
      }}
    />
  );

  const label = [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ');
  const link = officialManualLink(vehicle);
  const header = (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button type="button" onClick={onBack} className={`${BUTTON} flex-1`}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Garage
        </button>
        <button type="button" onClick={onEdit} className={`${BUTTON} flex-1`}>
          <Pencil className="size-4" aria-hidden="true" />
          Modifier
        </button>
      </div>
      <p className="text-sm text-muted">
        {ACTIVITY_INFO[vehicle.activity].label}
        {label ? ` · ${label}` : ''}
        {kind ? ` · ${BODY_LABEL[kind]}` : ''}
      </p>
      {link && (
        <div className="space-y-1">
          <a href={link.url} target="_blank" rel="noopener noreferrer" className={`${BUTTON} w-full`}>
            <BookOpen className="size-4" aria-hidden="true" />
            {link.label}
            <ExternalLink className="size-3.5 text-muted" aria-hidden="true" />
            <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
          </a>
          <p className="text-xs text-muted">
            {link.kind === 'portal'
              ? `Page des manuels du constructeur (${link.site}) : vous y choisirez votre modèle et votre année.`
              : link.kind === 'site'
                ? `Recherche limitée au site officiel du constructeur (${link.site}) : les résultats viennent de son site. Le manuel n'est ni copié ni enregistré dans l'application.`
                : `Pas de page de manuels connue pour cette marque : ouvre une recherche web (${link.site}) du manuel du propriétaire.`}
          </p>
        </div>
      )}
    </div>
  );

  if (!manual || !kind) {
    return (
      <div className="space-y-4">
        {header}
        <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">Pas de manuel ni de vue 3D pour ce type de véhicule : choisissez une moto, un quad, un 4x4, une voiture ou un VTT.</p>
      </div>
    );
  }

  const matches = query.trim() === '' ? null : searchTasks(manual, query);
  const selectedTasks = selected ? manual.tasks.filter((t) => t.part === selected) : [];
  const followable = manual.tasks.filter(hasInterval);
  const toFollow = followable.filter((t) => !followedItem(items, t)).length;
  const rank = (task: ManualTask) => ({ overdue: 0, soon: 1, ok: 2 })[viewByTask.get(task.id)?.status.state ?? 'ok'] + (viewByTask.has(task.id) ? 0 : 3);
  const reminders = [...followable].sort((a, b) => rank(a) - rank(b));

  return (
    <div className="space-y-4">
      {header}

      <div role="tablist" aria-label="Fiche du véhicule" className="flex gap-2">
        {TABS.map(({ id, label: text, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`vtab-${id}`}
            aria-selected={tab === id}
            aria-controls={`vpanel-${id}`}
            onClick={() => setTab(id)}
            className={`${CHIP} flex-1 justify-center ${tab === id ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}
          >
            <Icon className="size-4" aria-hidden="true" />
            {text}
          </button>
        ))}
      </div>

      {tab === 'vue3d' && (
        <div role="tabpanel" id="vpanel-vue3d" aria-labelledby="vtab-vue3d" className="space-y-3">
          <Suspense
            fallback={
              <div role="status" className="grid h-72 place-items-center rounded-3xl bg-surface-2 text-sm text-muted md:h-80">
                Chargement de la vue 3D…
              </div>
            }
          >
            <Vehicle3D kind={kind} color={vehicle.color} marks={marks} selected={selected} onSelect={choosePart} onClear={() => setSelected(null)} />
          </Suspense>
          <p className="text-xs text-muted">Glissez pour faire pivoter, pincez pour zoomer. Les repères indiquent l’emplacement approximatif des organes à entretenir sur un modèle stylisé ; vert : en ordre, orange : bientôt, rouge : à faire.</p>

          <PanelSection title="Organes à entretenir">
            <div role="group" aria-label="Organes à entretenir" className="flex flex-wrap gap-2">
              {markedParts.map((part) => {
                const mark = marks[part] ?? 'none';
                return (
                  <button
                    key={part}
                    type="button"
                    aria-pressed={selected === part}
                    onClick={() => choosePart(part)}
                    className={`${CHIP} ${selected === part ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}
                  >
                    <span aria-hidden="true" className={`size-2.5 rounded-full ${MARK_DOT[mark]}`} />
                    {PART_LABEL[part]}
                    {MARK_TEXT[mark] && <span className="sr-only"> : {MARK_TEXT[mark]}</span>}
                  </button>
                );
              })}
            </div>
          </PanelSection>

          {selected && (
            <div className="space-y-2">
              <h3 ref={cardRef} className="scroll-mb-44 text-sm font-semibold">
                {PART_LABEL[selected]}
              </h3>
              <ul className="space-y-2">{selectedTasks.map(card)}</ul>
            </div>
          )}
        </div>
      )}

      {tab === 'manuel' && (
        <div role="tabpanel" id="vpanel-manuel" aria-labelledby="vtab-manuel" className="space-y-4">
          <p className="text-sm text-muted">
            <span className="font-semibold text-fg">{manual.title}.</span> {manual.intro}
          </p>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Rechercher dans le manuel</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ex. vidange, filtre à air, chaîne, liquide de frein"
              autoComplete="off"
              spellCheck={false}
              className={FIELD}
            />
          </label>

          {matches ? (
            matches.length === 0 ? (
              <p role="status" className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">
                Aucune instruction ne correspond. Essayez un autre mot : le nom de la pièce (filtre, chaîne, frein), l’opération (vidange, purge) ou un symptôme.
              </p>
            ) : (
              <>
                <p role="status" className="text-xs text-muted">
                  {matches.length} résultat{matches.length > 1 ? 's' : ''}
                </p>
                <ul className="space-y-2">{matches.map((hit) => card(hit.task))}</ul>
              </>
            )
          ) : (
            <>
              {manual.specs.length > 0 && (
                <PanelSection title="Fiche technique">
                  <dl className="space-y-1.5 rounded-2xl bg-surface-2 p-3 text-sm">
                    {manual.specs.map((spec) => (
                      <div key={spec.label} className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
                        <dt className="shrink-0 font-medium sm:w-32">{spec.label}</dt>
                        <dd className="text-muted">{spec.value}</dd>
                      </div>
                    ))}
                  </dl>
                </PanelSection>
              )}
              <PanelSection title="Entretiens">
                <ul className="space-y-2">{manual.tasks.map(card)}</ul>
              </PanelSection>
            </>
          )}

          <div className="space-y-2 rounded-2xl bg-surface-2 p-3 text-xs text-muted">
            <p>{MANUAL_DISCLAIMER}</p>
            <ul className="list-disc space-y-1 pl-4">
              {manual.sources.map((source) => (
                <li key={source.label}>
                  {source.url ? (
                    <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
                      {source.label}
                    </a>
                  ) : (
                    source.label
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === 'rappels' && (
        <div role="tabpanel" id="vpanel-rappels" aria-labelledby="vtab-rappels" className="space-y-3">
          <p className="text-sm text-muted">
            Les rappels comptent les kilomètres et les heures de sortie de vos traces enregistrées avec ce véhicule depuis le dernier entretien. Indiquez la date du dernier entretien dans « Statistiques et entretien ».
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={toFollow === 0 || !canFollow} onClick={() => followAll(manual)} className={`${BUTTON} flex-1`}>
              <ListChecks className="size-4" aria-hidden="true" />
              {toFollow === 0 ? 'Tous les entretiens sont suivis' : `Suivre les ${toFollow} entretiens du manuel`}
            </button>
            <button type="button" onClick={() => useUiStore.getState().togglePanel('stats')} className={`${BUTTON} flex-1`}>
              <Wrench className="size-4" aria-hidden="true" />
              Statistiques et entretien
            </button>
          </div>
          <ul className="space-y-2">{reminders.map(card)}</ul>
        </div>
      )}
    </div>
  );
}
