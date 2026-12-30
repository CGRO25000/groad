import { useId } from 'react';
import { PanelSection } from '@/components/Panel';
import { FIELD } from '@/features/account/ui';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { getLanguage, t } from '@/i18n/i18n';
import { useLanguage } from '@/i18n/useLanguage';
import { countryOptions, emergencyNumbersFor } from './countries';

// Pays d'origine : numéros d'urgence de l'alerte de sécurité, devise par défaut des voyages.
export function CountrySection() {
  useLanguage();
  const id = useId();
  const country = useSettingsStore((s) => s.country);
  const setCountry = useSettingsStore((s) => s.setCountry);
  return (
    <PanelSection title={t('Pays')}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {t("Pays d'origine")}
      </label>
      <select id={id} value={country ?? ''} onChange={(e) => setCountry(e.target.value || null)} className={FIELD}>
        <option value="">{t('Non précisé')}</option>
        {countryOptions(getLanguage()).map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>
      <p className="mt-2 text-xs text-muted">
        {t("Numéros d'urgence : {numbers}. Ils servent à l'alerte « Tout va bien ? ». La devise par défaut des voyages suit aussi ce choix.", { numbers: emergencyNumbersFor(country).map((n) => n.number).join(', ') })}
      </p>
    </PanelSection>
  );
}
