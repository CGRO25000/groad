import { useCalibrationStore } from './calibrationStore';
import { MIN_FEEDBACK, shiftFor, type Feedback } from './calibration';
import type { Activity } from '@/features/routes/types';
import { ACTIVITY_INFO } from '@/features/routes/activities';

const CHOICES: { delta: Feedback['delta']; label: string }[] = [
  { delta: -1, label: "C'était plus facile" },
  { delta: 0, label: 'Comme prévu' },
  { delta: 1, label: "C'était plus dur" },
];

const VERDICT: Record<Feedback['delta'], string> = { [-1]: 'plus facile que prévu', 0: 'conforme à l’estimation', 1: 'plus dur que prévu' };

export function shiftSentence(shift: number, count: number): string {
  if (count < MIN_FEEDBACK) return `${count} retour${count > 1 ? 's' : ''} sur ${MIN_FEEDBACK} nécessaires avant d'ajuster l'estimation.`;
  if (shift === 0) return `Estimation conservée telle quelle (${count} retours).`;
  const levels = Math.abs(shift);
  return `Estimation ${shift < 0 ? 'allégée' : 'durcie'} de ${levels} niveau${levels > 1 ? 'x' : ''} d'après vos ${count} retours.`;
}

// Retour « plus facile / plus dur » après une sortie : l'estimation de difficulté de ce véhicule s'en rapproche (à partir de 3 retours).
export function FeedbackCard({ id, activity }: { id: string; activity: Activity }) {
  const feedback = useCalibrationStore((s) => s.feedback);
  const current = feedback.find((f) => f.id === id);
  const { shift, count } = shiftFor(feedback, activity);

  return (
    <div className="space-y-2 rounded-2xl bg-surface-2 p-3 text-sm">
      {current ? (
        <div className="flex items-center justify-between gap-2">
          <p>Votre retour : {VERDICT[current.delta]}.</p>
          <button
            type="button"
            onClick={() => useCalibrationStore.getState().remove(id)}
            className="min-h-11 shrink-0 rounded-2xl bg-surface px-3 font-medium focus-visible:outline-2 focus-visible:outline-accent"
          >
            Changer
          </button>
        </div>
      ) : (
        <>
          <p className="font-medium">Après la sortie : cette difficulté était-elle juste ?</p>
          <div className="grid grid-cols-3 gap-2">
            {CHOICES.map(({ delta, label }) => (
              <button
                key={delta}
                type="button"
                onClick={() => useCalibrationStore.getState().record({ id, activity, at: Date.now(), delta, shift })}
                className="min-h-11 rounded-2xl bg-surface px-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent"
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
      <p className="text-xs text-muted">
        {ACTIVITY_INFO[activity].label} : {shiftSentence(shift, count)}
      </p>
    </div>
  );
}
