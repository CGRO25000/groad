import { PanelSection } from '@/components/Panel';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { ACTIVITY_ORDER, type Activity } from '@/features/routes/types';
import { MIN_FEEDBACK, shiftFor } from './calibration';
import { useCalibrationStore } from './calibrationStore';
import { shiftSentence } from './FeedbackCard';
import { useDurationFactor } from './useCalibration';

function Row({ activity }: { activity: Activity }) {
  const feedback = useCalibrationStore((s) => s.feedback);
  const { shift, count } = shiftFor(feedback, activity);
  const { factor, count: tracks } = useDurationFactor(activity);
  return (
    <li className="rounded-2xl bg-surface-2 p-3 text-sm">
      <div className="font-medium">{ACTIVITY_INFO[activity].label}</div>
      <div className="text-xs text-muted">Difficulté : {shiftSentence(shift, count)}</div>
      <div className="text-xs text-muted">
        Durées :{' '}
        {tracks < MIN_FEEDBACK
          ? `${tracks} trace${tracks > 1 ? 's' : ''} exploitable${tracks > 1 ? 's' : ''} sur ${MIN_FEEDBACK} nécessaires.`
          : factor === 1
            ? `estimations conservées (${tracks} traces).`
            : `estimations multipliées par ${String(factor).replace('.', ',')} d'après vos ${tracks} traces.`}
      </div>
    </li>
  );
}

// Ce que l'application a appris de vos sorties, véhicule par véhicule, avec de quoi tout remettre à zéro.
export function CalibrationSection() {
  const total = useCalibrationStore((s) => s.feedback.length);
  return (
    <PanelSection title="Difficulté et durées">
      <p className="mb-3 text-sm text-muted">
        Vos retours « plus facile / plus dur » et vos traces enregistrées ajustent les estimations, véhicule par véhicule, à partir de {MIN_FEEDBACK} sorties. Tout reste sur cet appareil.
      </p>
      <ul className="space-y-2">
        {ACTIVITY_ORDER.map((activity) => (
          <Row key={activity} activity={activity} />
        ))}
      </ul>
      {total > 0 && (
        <button
          type="button"
          onClick={() => {
            if (window.confirm('Effacer tous vos retours de difficulté ? Les estimations reviendront à leur valeur brute.')) useCalibrationStore.getState().reset();
          }}
          className="mt-3 min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
        >
          Effacer mes retours ({total})
        </button>
      )}
    </PanelSection>
  );
}
