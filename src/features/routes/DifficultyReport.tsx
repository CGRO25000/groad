import { useEffect, useMemo } from 'react';
import { EventList, RatingBadge } from '@/features/analysis/EventList';
import { useEventsStore } from '@/features/analysis/eventsStore';
import { analyzeRoute } from '@/features/analysis/routeAnalysis';
import { DIFFICULTIES, DIFFICULTY_LABEL, KIND_INFO, RATING_LABEL, RATING_ORDER } from '@/features/analysis/types';
import { applyShift } from '@/features/calibration/calibration';
import { useRatingShift } from '@/features/calibration/useCalibration';
import { useEditorStore } from './editorStore';

// Niveau de difficulté voulu pour le parcours en cours de création.
export function DifficultyChoice() {
  const difficulty = useEditorStore((s) => s.difficulty);
  const setDifficulty = useEditorStore((s) => s.setDifficulty);

  return (
    <div>
      <div className="mb-1 text-sm text-muted">Niveau de difficulté</div>
      <div role="radiogroup" aria-label="Niveau de difficulté" className="grid grid-cols-3 gap-2">
        {DIFFICULTIES.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={difficulty === id}
            onClick={() => setDifficulty(id)}
            className={`min-h-11 rounded-2xl px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
              difficulty === id ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'
            }`}
          >
            {DIFFICULTY_LABEL[id]}
          </button>
        ))}
      </div>
    </div>
  );
}

// Difficulté constatée sur le parcours en cours d'édition (tronçons calculés et pentes du profil d'altitude).
export function useEditorAnalysis() {
  const path = useEditorStore((s) => s.path);
  const profile = useEditorStore((s) => s.profile);
  const activity = useEditorStore((s) => s.activity);
  const routed = path.segments.some((s) => s.state === 'routed');
  const profileValid = profile.status === 'ready' && profile.signature === path.signature;

  const analysis = useMemo(
    () =>
      analyzeRoute({
        parts: path.segments,
        coords: path.coords,
        ele: profileValid ? profile.ele : null,
        stepM: profile.stepM,
        activity,
      }),
    [path, profile, profileValid, activity],
  );
  return { analysis, routed, profileValid };
}

// Difficulté constatée sur le parcours calculé, avec les passages concernés.
export function DifficultyReport() {
  const difficulty = useEditorStore((s) => s.difficulty);
  const activity = useEditorStore((s) => s.activity);
  const shift = useRatingShift(activity);
  const { analysis, routed } = useEditorAnalysis();

  useEffect(() => {
    useEventsStore.getState().setEvents(routed ? analysis.events : []);
    return () => useEventsStore.getState().setEvents([]);
  }, [analysis, routed]);

  if (!routed) return null;

  const difficult = analysis.events.filter((e) => KIND_INFO[e.kind].group === 'difficulty');
  const regulation = analysis.events.filter((e) => KIND_INFO[e.kind].group === 'regulation');
  const rating = applyShift(analysis.rating, shift);
  const exceeds = RATING_ORDER.indexOf(rating) > DIFFICULTIES.indexOf(difficulty);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">Difficulté constatée</span>
        <RatingBadge rating={analysis.rating} activity={activity} />
      </div>
      {exceeds && (
        <p className="text-xs text-danger" role="status">
          Le parcours dépasse le niveau choisi ({DIFFICULTY_LABEL[difficulty]}) : {RATING_LABEL[rating].toLowerCase()}.
        </p>
      )}
      <EventList events={difficult} panel="left" empty="Aucun passage difficile relevé." />
      {regulation.length > 0 && (
        <>
          <div className="pt-1 text-sm font-semibold">Réglementation et obstacles</div>
          <EventList events={regulation} panel="left" empty="" />
        </>
      )}
      <p className="text-xs text-muted">Indicatif, d'après OpenStreetMap et le relief : vérifiez sur place.</p>
    </div>
  );
}
