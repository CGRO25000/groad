import { ChevronDown, Copy, ExternalLink, Pencil, Send } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useUiStore } from '@/app/uiStore';
import { Panel } from '@/components/Panel';
import { deleteWithUndo } from '@/components/undoDelete';
import { RatingBadge } from '@/features/analysis/EventList';
import { analysisOfRoute } from '@/features/analysis/routeAnalysis';
import { DIFFICULTY_LABEL, type Rating } from '@/features/analysis/types';
import { applyShift, shiftFor } from '@/features/calibration/calibration';
import { useCalibrationStore } from '@/features/calibration/calibrationStore';
import { isShown, useDisplayStore } from '@/features/display/displayStore';
import { ImportButton } from '@/features/exchange/ExportSection';
import { identityOf } from '@/features/identity/identity';
import { startNavigation } from '@/features/navigation/navController';
import { OfflineChip } from '@/features/offline/OfflineChip';
import { useOfflineStore } from '@/features/offline/offlineStore';
import { openRecorder, showTrack, toggleTrackDisplay } from '@/features/recording/recorder';
import { useTracksStore } from '@/features/recording/tracksStore';
import type { Track } from '@/features/recording/types';
import { routePath, routeSplit, terrainShare } from '@/features/routing/path';
import { shareRoute } from '@/features/share/shareRoute';
import { membershipOf, tripGroups, tripsLabel, type Membership } from '@/features/trips/membership';
import { useTripsStore } from '@/features/trips/tripsStore';
import { useTripsUiStore } from '@/features/trips/tripsUiStore';
import { STATUS_LABEL, statusOf } from '@/features/trips/types';
import { formatDate, formatDistance, formatDuration, formatElevation, formatSpeedKmh } from '@/lib/format';
import { ACTIVITY_INFO } from './activities';
import { filterItems, filterOnly, groupItems, type Facts, type Group, type TraceFilter } from './filter';
import { editRoute, showRoute, startNewRoute, toggleRouteDisplay } from './routeActions';
import { cleanupAttachments, useRoutesStore } from './routesStore';
import { type RoutesTab, useRoutesUiStore } from './routesUiStore';
import { Action, Empty, EmptyAction, Item, Tag } from './TraceItem';
import { TraceDetail } from './TraceDetail';
import { TraceFilters } from './TraceFilters';
import type { Activity, Route } from './types';

// Véhicules et difficultés présents dans une liste : seuls ceux-là sont proposés comme filtres.
const presentActivities = (items: { activity: Activity }[]): Activity[] => [...new Set(items.map((i) => i.activity))];
const presentRatings = (ratings: (Rating | null | undefined)[]): Rating[] => [...new Set(ratings.filter((r): r is Rating => !!r))];

const plural = (n: number, one: string, many: string): string => (n > 1 ? many : one);

// « 12 sur 30 parcours · 340 km » : ce que la liste affiche, sur ce qu'elle contient.
function summaryOf(shown: number, total: number, distanceM: number, one: string, many: string): string {
  return `${shown}${shown !== total ? ` sur ${total}` : ''} ${plural(shown, one, many)} · ${formatDistance(distanceM)}`;
}

interface RouteRow {
  route: Route;
  rating: Rating;
  facts: Facts;
}

// Parcours d'une liste avec ce que les filtres en savent : difficulté ressentie, voyages, téléchargement hors ligne.
function useRouteRows(routes: readonly Route[], membership: Membership): RouteRow[] {
  const feedback = useCalibrationStore((s) => s.feedback);
  const areas = useOfflineStore((s) => s.areas);
  return useMemo(
    () =>
      routes.map((route) => {
        const rating = applyShift(analysisOfRoute(route).rating, shiftFor(feedback, route.activity).shift);
        const refs = membership.routes.get(route.id);
        const text = [route.notes, ...(route.stepNames ?? []), ...(route.pois ?? []).map((p) => p.name), ...(refs ?? []).map((r) => r.name)].filter(Boolean).join(' ');
        const facts: Facts = {
          name: route.name,
          activity: route.activity,
          distanceM: route.stats.distanceM,
          at: route.updatedAt,
          rating,
          ascentM: route.stats.ascentM,
          terrain: terrainShare(routeSplit(route)),
          text,
          offline: areas[route.id] !== undefined,
          inTrip: (refs?.length ?? 0) > 0,
        };
        return { route, rating, facts };
      }),
    [routes, membership, feedback, areas],
  );
}

function RouteItem({ row, tags, onOpen }: { row: RouteRow; tags?: ReactNode; onOpen: (id: string) => void }) {
  const { route, rating } = row;
  const shown = useDisplayStore((s) => isShown(s.shown, 'route', route.id));
  const { distanceM, ascentM } = route.stats;
  const share = terrainShare(routeSplit(route));
  return (
    <Item
      name={route.name}
      identity={identityOf(route)}
      shown={shown}
      rating={<RatingBadge rating={rating} />}
      tags={tags}
      meta={
        <>
          {ACTIVITY_INFO[route.activity].label} · {formatDistance(distanceM)}
          {ascentM !== null && ` · +${formatElevation(ascentM)}`}
          {share !== null && ` · ${Math.round(share * 100)} % terrain`}
          {` · niveau voulu : ${DIFFICULTY_LABEL[route.difficulty ?? 'medium']}`} · {formatDate(route.updatedAt)}
          <OfflineChip ownerId={route.id} />
        </>
      }
      onOpen={() => {
        // Ouvrir un parcours l'affiche aussi sur la carte, cadré.
        showRoute(route);
        onOpen(route.id);
      }}
      onToggle={() => toggleRouteDisplay(route)}
      onIdentity={(identity) => void useRoutesStore.getState().setIdentity(route.id, identity)}
      onNavigate={() => startNavigation({ kind: 'route', route })}
      extra={
        <>
          <Action label="Modifier" icon={Pencil} onClick={() => editRoute(route)} />
          <Action label="Partager le parcours" icon={Send} onClick={() => void shareRoute({ name: route.name, activity: route.activity, coords: routePath(route) })} />
          <Action label="Dupliquer" icon={Copy} onClick={() => void useRoutesStore.getState().duplicate(route.id)} />
        </>
      }
      remove={() =>
        void deleteWithUndo({
          label: route.name,
          remove: () => useRoutesStore.getState().detach(route.id),
          restore: () => useRoutesStore.getState().save(route),
          finalize: () => void cleanupAttachments(route.id),
        })
      }
    />
  );
}

// Liste découpée en groupes (mois, véhicule, difficulté) quand un regroupement est choisi.
function Groups<T>({ groups, render }: { groups: Group<T>[]; render: (item: T) => ReactNode }) {
  return (
    <>
      {groups.map((group) => (
        <section key={group.key} aria-label={group.label || undefined} className="space-y-2">
          {group.label && (
            <h3 className="flex items-baseline gap-2 text-xs font-semibold tracking-wider text-muted uppercase">
              {group.label}
              <span className="font-normal tabular-nums">{group.items.length}</span>
            </h3>
          )}
          <ul className="space-y-3">{group.items.map(render)}</ul>
        </section>
      ))}
    </>
  );
}

interface ListProps {
  filter: TraceFilter;
  onFilter: (filter: TraceFilter) => void;
  membership: Membership;
  onOpen: (id: string) => void;
}

// Parcours créés ou importés à la main. Ceux que le calcul automatique d'un voyage a produits se rangent dans l'onglet Voyages.
function RoutesList({ filter, onFilter, membership, onOpen }: ListProps) {
  const routes = useRoutesStore((s) => s.routes);
  const loaded = useRoutesStore((s) => s.loaded);
  const own = useMemo(() => routes.filter((r) => !membership.generated.has(r.id)), [routes, membership]);
  const rows = useRouteRows(own, membership);
  const visible = useMemo(() => filterItems(rows, filter, (r) => r.facts), [rows, filter]);
  const groups = useMemo(() => groupItems(visible, filter.group, (r) => r.facts), [visible, filter.group]);

  if (!loaded) return <p className="text-sm text-muted">Chargement…</p>;
  if (own.length === 0) {
    return <EmptyAction text="Aucun parcours créé. Tracez-en un sur la carte ou importez un fichier GPX ci-dessus." label="Créer un parcours" onAction={startNewRoute} />;
  }

  return (
    <div className="space-y-3">
      <TraceFilters
        value={filter}
        onChange={onFilter}
        activities={presentActivities(own)}
        ratings={presentRatings(rows.map((r) => r.rating))}
        summary={summaryOf(visible.length, own.length, visible.reduce((sum, r) => sum + r.route.stats.distanceM, 0), 'parcours', 'parcours')}
        placeholder="Rechercher (nom, notes, lieux, voyage)"
      />
      {visible.length === 0 && <Empty>Aucun résultat.</Empty>}
      <Groups
        groups={groups}
        render={(row) => {
          const label = tripsLabel(membership.routes.get(row.route.id));
          return <RouteItem key={row.route.id} row={row} onOpen={onOpen} tags={label && <Tag>Voyage : {label}</Tag>} />;
        }}
      />
    </div>
  );
}

// Voyages avec leurs étapes : chaque voyage se replie, se filtre avec le reste et s'ouvre dans son panneau.
function TripsList({ filter, onFilter, membership, onOpen }: ListProps) {
  const trips = useTripsStore((s) => s.trips);
  const routes = useRoutesStore((s) => s.routes);
  const collapsed = useRoutesUiStore((s) => s.collapsed);
  const stageRoutes = useMemo(() => {
    const groups = tripGroups(trips, routes);
    return { groups, all: [...new Map(groups.flatMap((g) => g.stages.map((s) => [s.route.id, s.route] as const))).values()] };
  }, [trips, routes]);
  const rows = useRouteRows(stageRoutes.all, membership);
  const byId = useMemo(() => new Map(rows.map((r) => [r.route.id, r])), [rows]);

  const shown = useMemo(
    () =>
      stageRoutes.groups.flatMap((group) => {
        const kept = filterOnly(
          group.stages.flatMap((stage) => {
            const row = byId.get(stage.route.id);
            return row ? [{ stage, row }] : [];
          }),
          filter,
          (x) => x.row.facts,
        );
        return kept.length > 0 ? [{ group, kept }] : [];
      }),
    [stageRoutes.groups, byId, filter],
  );
  const total = stageRoutes.groups.reduce((sum, g) => sum + g.stages.length, 0);
  const visibleCount = shown.reduce((sum, s) => sum + s.kept.length, 0);
  const visibleDistance = shown.reduce((sum, s) => sum + s.kept.reduce((d, k) => d + k.row.route.stats.distanceM, 0), 0);

  return (
    <div className="space-y-3">
      <TraceFilters
        value={filter}
        onChange={onFilter}
        activities={presentActivities(rows.map((r) => r.route))}
        ratings={presentRatings(rows.map((r) => r.rating))}
        summary={summaryOf(visibleCount, total, visibleDistance, 'étape', 'étapes')}
        placeholder="Rechercher (voyage, étape, lieu…)"
        orderable={false}
        withTrips={false}
      />
      {shown.length === 0 && <Empty>Aucun résultat.</Empty>}
      {shown.map(({ group, kept }) => {
        const { trip } = group;
        const open = !collapsed.includes(trip.id);
        const distance = kept.reduce((sum, k) => sum + k.row.route.stats.distanceM, 0);
        return (
          <section key={trip.id} aria-label={`Voyage ${trip.name}`} className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => useRoutesUiStore.getState().toggleTrip(trip.id)}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-accent"
              >
                <ChevronDown className={`size-4 shrink-0 transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-semibold break-words">{trip.name}</span>
                  <span className="block text-xs text-muted">
                    {STATUS_LABEL[statusOf(trip)]} · {kept.length === group.stages.length ? `${kept.length} ${plural(kept.length, 'étape', 'étapes')}` : `${kept.length} sur ${group.stages.length} étapes`} · {formatDistance(distance)}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Ouvrir le voyage ${trip.name}`}
                title="Ouvrir le voyage"
                onClick={() => {
                  useTripsUiStore.getState().open(trip.id);
                  useUiStore.getState().togglePanel('trips');
                }}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <ExternalLink className="size-4" aria-hidden="true" />
              </button>
            </div>
            {open && (
              <ul className="space-y-3">
                {kept.map(({ stage, row }) => (
                  <RouteItem key={row.route.id} row={row} onOpen={onOpen} tags={<Tag>Étape {stage.day}{trip.autoRouteIds?.includes(row.route.id) ? ' · itinéraire automatique' : ''}</Tag>} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function TracksList({ filter, onFilter, membership, onOpen }: ListProps) {
  const tracks = useTracksStore((s) => s.tracks);
  const loaded = useTracksStore((s) => s.loaded);
  const feedback = useCalibrationStore((s) => s.feedback);
  const areas = useOfflineStore((s) => s.areas);
  const ratingOf = (track: Track): Rating | null => (track.analysis ? applyShift(track.analysis.rating, shiftFor(feedback, track.activity).shift) : null);

  const factsOf = (track: Track): Facts => {
    const refs = membership.tracks.get(track.id);
    return {
      name: track.name,
      activity: track.activity,
      distanceM: track.stats.distanceM,
      at: track.createdAt ?? 0,
      rating: ratingOf(track),
      ascentM: track.stats.ascentM,
      terrain: terrainShare(track.analysis?.split ?? null),
      text: [track.notes, ...(refs ?? []).map((r) => r.name)].filter(Boolean).join(' '),
      offline: areas[track.id] !== undefined,
      inTrip: (refs?.length ?? 0) > 0,
    };
  };
  const visible = useMemo(() => filterItems(tracks, filter, factsOf), [tracks, filter, feedback, areas, membership]);
  const groups = useMemo(() => groupItems(visible, filter.group, factsOf), [visible, filter.group, feedback, areas, membership]);
  const shown = useDisplayStore((s) => s.shown);

  if (!loaded) return <p className="text-sm text-muted">Chargement…</p>;
  if (tracks.length === 0) {
    return (
      <EmptyAction
        text="Aucune trace enregistrée. Enregistrez une sortie en roulant, ou importez un fichier GPX ci-dessus."
        label="Enregistrer un parcours"
        onAction={() => {
          useUiStore.getState().closePanel();
          openRecorder();
        }}
      />
    );
  }

  return (
    <div className="space-y-3">
      <TraceFilters
        value={filter}
        onChange={onFilter}
        activities={presentActivities(tracks)}
        ratings={presentRatings(tracks.map(ratingOf))}
        summary={summaryOf(visible.length, tracks.length, visible.reduce((sum, t) => sum + t.stats.distanceM, 0), 'trace', 'traces')}
        placeholder="Rechercher (nom, notes, voyage)"
      />
      {visible.length === 0 && <Empty>Aucun résultat.</Empty>}
      <Groups
        groups={groups}
        render={(track) => {
          const { distanceM, durationS, avgSpeedMs, ascentM } = track.stats;
          const label = tripsLabel(membership.tracks.get(track.id));
          return (
            <Item
              key={track.id}
              name={track.name}
              identity={identityOf(track)}
              shown={isShown(shown, 'track', track.id)}
              rating={track.analysis && <RatingBadge rating={ratingOf(track)!} />}
              tags={label && <Tag>Voyage : {label}</Tag>}
              meta={
                <>
                  {ACTIVITY_INFO[track.activity].label} · {formatDistance(distanceM)} · {formatDuration(durationS)}
                  {avgSpeedMs !== null && ` · ${formatSpeedKmh(avgSpeedMs)} km/h moy.`}
                  {ascentM !== null && ` · +${formatElevation(ascentM)}`} · {formatDate(track.createdAt)}
                  <OfflineChip ownerId={track.id} />
                </>
              }
              onOpen={() => {
                showTrack(track);
                onOpen(track.id);
              }}
              onToggle={() => toggleTrackDisplay(track)}
              onIdentity={(identity) => void useTracksStore.getState().setIdentity(track.id, identity)}
              onNavigate={() => startNavigation({ kind: 'track', track })}
              extra={null}
              remove={() =>
                void deleteWithUndo({
                  label: track.name,
                  remove: () => useTracksStore.getState().detach(track.id),
                  restore: () => useTracksStore.getState().save(track),
                  finalize: () => void cleanupAttachments(track.id),
                })
              }
            />
          );
        }}
      />
    </div>
  );
}

export default function RoutesPanel() {
  const tab = useRoutesUiStore((s) => s.tab);
  const filters = useRoutesUiStore((s) => s.filters);
  const [detail, setDetail] = useState<{ kind: 'route' | 'track'; id: string } | null>(null);
  const routes = useRoutesStore((s) => s.routes);
  const trackCount = useTracksStore((s) => s.tracks.length);
  const trips = useTripsStore((s) => s.trips);

  const membership = useMemo(() => membershipOf(trips), [trips]);
  const groups = useMemo(() => tripGroups(trips, routes), [trips, routes]);
  const tripRouteCount = useMemo(() => new Set(groups.flatMap((g) => g.stages.map((s) => s.route.id))).size, [groups]);
  const ownCount = routes.filter((r) => !membership.generated.has(r.id)).length;

  useEffect(() => {
    if (!useOfflineStore.getState().loaded) void useOfflineStore.getState().load();
    if (!useTripsStore.getState().loaded) void useTripsStore.getState().load();
  }, []);

  if (detail) {
    return (
      <Panel title="Détails du parcours" peek>
        <TraceDetail kind={detail.kind} id={detail.id} onBack={() => setDetail(null)} />
      </Panel>
    );
  }

  // L'onglet Voyages n'existe que lorsqu'un voyage a des étapes.
  const tabs: { id: RoutesTab; label: string; count: number }[] = [
    { id: 'routes', label: 'Créés', count: ownCount },
    ...(groups.length > 0 ? [{ id: 'trips' as const, label: 'Voyages', count: tripRouteCount }] : []),
    { id: 'tracks', label: 'Enregistrés', count: trackCount },
  ];
  const current: RoutesTab = tabs.some((t) => t.id === tab) ? tab : 'routes';
  const lists: Record<RoutesTab, typeof RoutesList> = { routes: RoutesList, trips: TripsList, tracks: TracksList };
  const List = lists[current];

  return (
    <Panel title="Mes parcours">
      <div role="tablist" aria-label="Type de parcours" className={`grid gap-1 rounded-2xl bg-surface-2 p-1 ${tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {tabs.map(({ id, label, count }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={current === id}
            onClick={() => useRoutesUiStore.getState().setTab(id)}
            className={`min-h-11 rounded-xl px-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${current === id ? 'bg-accent text-accent-fg' : 'text-fg'}`}
          >
            {label} ({count})
          </button>
        ))}
      </div>
      <ImportButton />
      <div role="tabpanel">
        <List
          filter={filters[current]}
          onFilter={(filter) => useRoutesUiStore.getState().setFilter(current, filter)}
          membership={membership}
          onOpen={(id) => setDetail({ kind: current === 'tracks' ? 'track' : 'route', id })}
        />
      </div>
    </Panel>
  );
}
