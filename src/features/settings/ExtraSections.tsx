import { PanelSection } from '@/components/Panel';
import { Switch } from '@/components/Switch';
import { crashReportsAvailable, crashReportsEnabled, setCrashReports } from '@/features/feedback/crashReport';
import { SAVER_MODES, usePowerStore, useBatterySaver, type SaverMode } from '@/features/power/power';
import { getLanguage, LANGUAGES, setLanguage, t } from '@/i18n/i18n';
import { useLanguage } from '@/i18n/useLanguage';
import { useState } from 'react';

const CHOICE = 'min-h-11 min-w-[4.5rem] flex-1 rounded-2xl px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

export function LanguageSection() {
  const language = useLanguage();
  return (
    <PanelSection title={t('Langue')}>
      <div role="radiogroup" aria-label={t('Langue')} className="grid grid-cols-2 gap-2">
        {LANGUAGES.map((l) => (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={language === l.id}
            lang={l.id}
            onClick={() => void setLanguage(l.id)}
            className={`${CHOICE} ${language === l.id ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}
          >
            {l.label}
          </button>
        ))}
      </div>
      {getLanguage() !== 'fr' && <p className="mt-2 text-xs text-muted">{t('Les textes pas encore traduits restent en français.')}</p>}
    </PanelSection>
  );
}

export function BatterySection() {
  useLanguage();
  const mode = usePowerStore((s) => s.mode);
  const level = usePowerStore((s) => s.level);
  const active = useBatterySaver();
  const label: Record<SaverMode, string> = { off: t('Jamais'), auto: t('Automatique'), on: t('Toujours') };
  return (
    <PanelSection title={t('Économie de batterie')}>
      <div role="radiogroup" aria-label={t('Économie de batterie')} className="flex flex-wrap gap-2">
        {SAVER_MODES.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => usePowerStore.getState().setMode(m)} className={`${CHOICE} ${mode === m ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'}`}>
            {label[m]}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">
        {t("Sans animations, carte dessinée en résolution standard (plus légère à afficher), pas de 3D automatique en navigation, envois du suivi en direct et lectures du groupe deux à trois fois plus espacés. « Automatique » s'active sous 20 % de batterie hors charge, si l'appareil indique son niveau.")}
      </p>
      <p role="status" className="mt-1 text-xs">
        {active ? t('Économie de batterie active.') : mode === 'auto' && level === null ? t("Niveau de batterie non fourni par ce navigateur : « Automatique » reste inactif.") : ''}
      </p>
    </PanelSection>
  );
}

export function CrashReportSection() {
  useLanguage();
  const [on, setOn] = useState(crashReportsEnabled);
  if (!crashReportsAvailable()) return null;
  return (
    <PanelSection title={t('Rapports de plantage')}>
      <Switch
        checked={on}
        onChange={(value) => {
          setCrashReports(value);
          setOn(value);
        }}
        label={t('Envoyer les rapports de plantage')}
        description={t("Si Groad s'arrête sur une erreur, envoie le message technique (version, navigateur, pile d'appels) au service de suggestions. Jamais de position, de parcours ni de photo. Désactivé par défaut.")}
      />
    </PanelSection>
  );
}
