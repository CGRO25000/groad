import { useEffect, useState } from 'react';
import { Switch } from '@/components/Switch';
import { useToastStore } from '@/components/toastStore';
import { FIELD, PRIMARY, SECONDARY } from '@/features/account/ui';
import { useEntitlementStore } from '@/features/billing/entitlements';
import { countryOptions } from '@/features/country/countries';
import { LEGAL_VERSION, MIN_AGE, legalUrl } from '@/features/legal/legal';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { ACTIVITY_ORDER, type Activity } from '@/features/routes/types';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { getLanguage, t } from '@/i18n/i18n';
import { useLanguage } from '@/i18n/useLanguage';
import { acceptLegal, exportMyData, saveDetails, setConsent, useOnlineProfileStore } from './profile';
import { checkBirthYear, legalAccepted, type Frequency, type Gender, type Purpose } from './profileApi';

const LABEL = 'mb-1 block text-sm font-medium';
const CHECK = 'flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm';
const LINK = 'underline focus-visible:outline-2 focus-visible:outline-accent';

function LegalLinks() {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      <a href={legalUrl('terms')} target="_blank" rel="noopener noreferrer" className={LINK}>
        {t("Lire les conditions d'utilisation")}
      </a>
      <a href={legalUrl('privacy')} target="_blank" rel="noopener noreferrer" className={LINK}>
        {t('Lire la politique de confidentialité')}
      </a>
    </p>
  );
}

function Choices<T extends string>({ legend, options, value, onChange }: { legend: string; options: [T, string][]; value: T[]; onChange: (next: T[]) => void }) {
  return (
    <fieldset>
      <legend className={LABEL}>{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map(([id, label]) => (
          <label key={id} className={CHECK}>
            <input
              type="checkbox"
              checked={value.includes(id)}
              onChange={(e) => onChange(e.target.checked ? [...value, id] : value.filter((x) => x !== id))}
              className="size-5 shrink-0 accent-accent"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// Profil du compte connecté : offre, accords, profil détaillé facultatif, nouveautés, export des données. Absent tant que la base n'a pas reçu la migration des comptes.
export function OnlineProfile() {
  useLanguage();
  const profile = useOnlineProfileStore((s) => s.profile);
  const busy = useOnlineProfileStore((s) => s.busy);
  const error = useOnlineProfileStore((s) => s.error);
  const plan = useEntitlementStore((s) => s.current);
  const settingsCountry = useSettingsStore((s) => s.country);

  const [year, setYear] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [country, setCountry] = useState('');
  const [activities, setActivities] = useState<Activity[]>([]);
  const [frequency, setFrequency] = useState<Frequency | ''>('');
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  // Le formulaire repart des valeurs gardées par le service chaque fois qu'elles changent.
  const saved = JSON.stringify(profile?.details ?? null);
  useEffect(() => {
    const details = profile?.details;
    if (!details) return;
    setYear(details.birthYear === null ? '' : String(details.birthYear));
    setGender(details.gender ?? '');
    setCountry(details.country ?? settingsCountry ?? '');
    setActivities(details.activities);
    setFrequency(details.ridingFrequency ?? '');
    setPurposes(details.purposes);
    setProblem(null);
  }, [saved]);

  if (!profile) return null;

  const toast = useToastStore.getState().push;
  const demographics = profile.consents.demographics;
  const genders: [Gender, string][] = [
    ['female', t('Femme')],
    ['male', t('Homme')],
    ['non_binary', t('Non binaire')],
    ['other', t('Autre')],
    ['undisclosed', t('Je préfère ne pas dire')],
  ];
  const frequencies: [Frequency, string][] = [
    ['rarely', t('Rarement')],
    ['monthly', t('Une fois par mois')],
    ['weekly', t('Chaque semaine')],
    ['daily', t('Presque tous les jours')],
  ];
  const purposeOptions: [Purpose, string][] = [
    ['leisure', t('Loisirs')],
    ['sport', t('Sport')],
    ['touring', t('Voyage et tourisme')],
    ['work', t('Professionnel')],
    ['training', t('Entraînement')],
    ['safety', t('Sécurité')],
  ];

  const save = async () => {
    const birth = checkBirthYear(year);
    if (!birth.ok) {
      setProblem(birth.error === 'too_young' ? t('Il faut avoir {age} ans ou plus.', { age: MIN_AGE }) : t('Année de naissance invalide : quatre chiffres, par exemple 1985.'));
      return;
    }
    setProblem(null);
    const ok = await saveDetails({ birthYear: birth.year, gender: gender || null, country: country || null, activities, ridingFrequency: frequency || null, purposes });
    if (ok) toast({ kind: 'success', message: t('Profil enregistré.') });
  };

  const exportData = async () => {
    if (await exportMyData()) toast({ kind: 'success', message: t('Données exportées.') });
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-surface-2 p-3 text-sm">
        <p className="font-medium">{t('Offre : {plan}', { plan: plan.name })}</p>
        {plan.features.includes('*') && plan.plan === 'free' && <p className="text-muted">{t('Toutes les fonctions sont incluses pour le moment.')}</p>}
        {plan.validUntil !== null && <p className="text-muted">{t("Valable jusqu'au {date}", { date: new Date(plan.validUntil).toLocaleDateString(getLanguage()) })}</p>}
      </div>

      {!legalAccepted(profile, LEGAL_VERSION) && (
        <div role="region" aria-label={t('Conditions à accepter')} className="space-y-2 rounded-2xl bg-surface-2 p-3 ring-1 ring-line">
          <p className="text-sm">{t("Les conditions d'utilisation et la politique de confidentialité ne sont pas encore acceptées pour ce compte (version {version}).", { version: LEGAL_VERSION })}</p>
          <LegalLinks />
          <button type="button" disabled={busy} onClick={() => void acceptLegal()} className={PRIMARY}>
            {t("J'ai {age} ans ou plus et j'accepte", { age: MIN_AGE })}
          </button>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="font-medium">{t('À propos de vous (facultatif)')}</h3>
        <p className="text-sm text-muted">
          {t('Ces informations servent seulement à des statistiques anonymes pour améliorer Groad. Elles ne sont jamais vendues ni liées à votre position, et vous pouvez les effacer à tout moment.')}
        </p>
        <Switch
          checked={demographics}
          onChange={(on) => void setConsent('demographics', on)}
          label={t('Renseigner mon profil détaillé')}
          description={t('Vous pouvez retirer cet accord quand vous voulez : les informations ci-dessous sont alors effacées.')}
        />
        {demographics && (
          <div className="space-y-3">
            <div>
              <label htmlFor="profile-year" className={LABEL}>
                {t('Année de naissance')}
              </label>
              <input id="profile-year" inputMode="numeric" maxLength={4} value={year} onChange={(e) => setYear(e.target.value)} placeholder="1985" aria-invalid={problem !== null} className={FIELD} />
            </div>
            <div>
              <label htmlFor="profile-gender" className={LABEL}>
                {t('Genre')}
              </label>
              <select id="profile-gender" value={gender} onChange={(e) => setGender(e.target.value as Gender | '')} className={FIELD}>
                <option value="">{t('Non renseigné')}</option>
                {genders.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="profile-country" className={LABEL}>
                {t('Pays')}
              </label>
              <select id="profile-country" value={country} onChange={(e) => setCountry(e.target.value)} className={FIELD}>
                <option value="">{t('Non renseigné')}</option>
                {countryOptions(getLanguage()).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Choices legend={t('Vous roulez surtout en')} options={ACTIVITY_ORDER.map((id): [Activity, string] => [id, ACTIVITY_INFO[id].label])} value={activities} onChange={setActivities} />
            <div>
              <label htmlFor="profile-frequency" className={LABEL}>
                {t('Fréquence de sortie')}
              </label>
              <select id="profile-frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency | '')} className={FIELD}>
                <option value="">{t('Non renseigné')}</option>
                {frequencies.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <Choices legend={t('Vos usages')} options={purposeOptions} value={purposes} onChange={setPurposes} />
            {problem && (
              <p role="alert" className="text-sm text-danger">
                {problem}
              </p>
            )}
            <button type="button" disabled={busy} onClick={() => void save()} className={PRIMARY}>
              {t('Enregistrer le profil')}
            </button>
          </div>
        )}
      </div>

      <Switch
        checked={profile.consents.marketing}
        onChange={(on) => void setConsent('marketing', on)}
        label={t('Nouveautés par e-mail')}
        description={t('Quelques messages par an sur les nouvelles fonctions. Désactivé par défaut ; vous pouvez vous désinscrire ici à tout moment.')}
      />
      <LegalLinks />
      <button type="button" disabled={busy} onClick={() => void exportData()} className={SECONDARY}>
        {t('Exporter mes données')}
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
