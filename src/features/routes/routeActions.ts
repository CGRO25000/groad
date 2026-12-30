import { busyReason } from '@/app/modes';
import { useToastStore } from '@/components/toastStore';
import { analyzeRoute } from '@/features/analysis/routeAnalysis';
import { isShown, useDisplayStore } from '@/features/display/displayStore';
import { newIdentity } from '@/features/identity/assign';
import { fitPoints } from '@/features/map/camera';
import { hasAvoid } from '@/features/routing/avoid';
import { routePath } from '@/features/routing/path';
import { useEditorStore } from './editorStore';
import { newId, useRoutesStore } from './routesStore';
import { computeStats } from './stats';
import { stepNamesOf } from './steps';
import type { Route } from './types';
import { useUiStore } from '@/app/uiStore';

// Refuse d'ouvrir l'éditeur pendant un enregistrement ou une navigation.
function canEdit(): boolean {
  const busy = busyReason('editor');
  if (busy) useToastStore.getState().push({ kind: 'info', message: busy });
  return busy === null;
}

// Un nouveau parcours ne se trace pas par-dessus celui qui était affiché.
export function startNewRoute(): void {
  if (!canEdit()) return;
  useUiStore.getState().closePanel();
  useDisplayStore.getState().hide();
  useEditorStore.getState().start();
}

export function editRoute(route: Route): void {
  if (!canEdit()) return;
  useUiStore.getState().closePanel();
  useDisplayStore.getState().show('route', route.id);
  useEditorStore.getState().startFrom(route);
}

export function defaultRouteName(timestamp: number): string {
  return `Parcours du ${new Date(timestamp).toLocaleDateString('fr-FR')}`;
}

export async function saveEditorRoute(): Promise<boolean> {
  const editor = useEditorStore.getState();
  if (editor.points.length < 2) return false;

  const now = Date.now();
  const { path } = editor;
  const profileValid = editor.profile.status === 'ready' && editor.profile.signature === path.signature;
  const ele = profileValid ? editor.profile.ele : null;
  const analysis = analyzeRoute({
    parts: path.segments,
    coords: path.coords,
    ele,
    stepM: editor.profile.stepM,
    activity: editor.activity,
  });
  const previous = editor.routeId ? useRoutesStore.getState().routes.find((r) => r.id === editor.routeId) : undefined;

  const route: Route = {
    id: editor.routeId ?? newId(),
    name: editor.name.trim() || defaultRouteName(now),
    activity: editor.activity,
    points: editor.points,
    closed: editor.closed,
    terrain: editor.terrain,
    difficulty: editor.difficulty,
    avoid: hasAvoid(editor.avoid) ? editor.avoid : undefined,
    legs: path.segments.map((s) => ({
      coords: s.coords,
      split: s.split,
      surface: s.surface ?? undefined,
      events: s.events ?? undefined,
      maneuvers: s.maneuvers,
    })),
    events: analysis.events,
    rating: analysis.rating,
    identity: previous?.identity ?? newIdentity(),
    pois: editor.pois.length > 0 ? editor.pois : undefined,
    stepNames: stepNamesOf(editor.points, editor.closed, editor.labels),
    notes: previous?.notes,
    rbNotes: previous?.rbNotes,
    stats: computeStats(path.coords, editor.activity, ele),
    profile: ele ? { stepM: editor.profile.stepM, ele: ele.map((v) => Math.round(v * 10) / 10) } : null,
    createdAt: editor.createdAt ?? now,
    updatedAt: now,
  };

  if (!(await useRoutesStore.getState().save(route))) return false;
  useDisplayStore.getState().show('route', route.id);
  editor.close();
  useToastStore.getState().push({ kind: 'success', message: `« ${route.name} » enregistré.` });
  return true;
}

// Affiche ce parcours seul sur la carte et le cadre.
export function showRoute(route: Route): void {
  useDisplayStore.getState().show('route', route.id);
  fitPoints(routePath(route));
}

export function toggleRouteDisplay(route: Route): void {
  if (isShown(useDisplayStore.getState().shown, 'route', route.id)) useDisplayStore.getState().hide();
  else showRoute(route);
}
