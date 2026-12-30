import { useState, type FormEvent } from 'react';
import { PanelSection } from '@/components/Panel';
import { Switch } from '@/components/Switch';
import { useToastStore } from '@/components/toastStore';
import { FIELD, PRIMARY, SECONDARY } from '@/features/account/ui';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { t } from '@/i18n/i18n';
import { useLanguage } from '@/i18n/useLanguage';
import { deleteAccount, signIn, signOut, signUp, useCloudStore } from './auth';
import { cloudConfigured } from './config';

const LABEL = 'mb-1 block text-sm font-medium';

// Compte en ligne et statistiques d'usage : visible seulement quand le service en ligne est configuré.
export function CloudSection() {
  useLanguage();
  const status = useCloudStore((s) => s.status);
  const email = useCloudStore((s) => s.email);
  const busy = useCloudStore((s) => s.busy);
  const info = useCloudStore((s) => s.info);
  const error = useCloudStore((s) => s.error);
  const usageStats = useSettingsStore((s) => s.usageStats);
  const setUsageStats = useSettingsStore((s) => s.setUsageStats);
  const [mail, setMail] = useState('');
  const [password, setPassword] = useState('');

  if (!cloudConfigured) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) void signIn(mail, password).then((ok) => ok && setPassword(''));
  };

  const remove = async () => {
    if (!window.confirm(t('Supprimer votre compte en ligne, son profil et vos statistiques ? Vos parcours sur cet appareil ne sont pas touchés.'))) return;
    if (await deleteAccount()) useToastStore.getState().push({ kind: 'success', message: t('Compte en ligne supprimé.') });
  };

  return (
    <PanelSection title={t('Compte en ligne')}>
      {status === 'signedIn' ? (
        <div className="space-y-3">
          <p className="text-sm">{t('Connecté : {email}', { email: email ?? '' })}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" disabled={busy} onClick={() => void signOut()} className={SECONDARY}>
              {t('Se déconnecter')}
            </button>
            <button type="button" disabled={busy} onClick={() => void remove()} className={`${SECONDARY} text-danger`}>
              {t('Supprimer mon compte en ligne')}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-3">
          <p className="text-sm text-muted">{t("Facultatif. Rattache ce profil à un compte en ligne (suggestions, assistance, suppression de vos données sur demande). Vos parcours restent sur l'appareil.")}</p>
          <div>
            <label htmlFor="cloud-email" className={LABEL}>
              {t('Adresse e-mail')}
            </label>
            <input id="cloud-email" type="email" value={mail} onChange={(e) => setMail(e.target.value)} autoComplete="email" maxLength={200} aria-invalid={error !== null} className={FIELD} />
          </div>
          <div>
            <label htmlFor="cloud-password" className={LABEL}>
              {t('Mot de passe (8 caractères minimum)')}
            </label>
            <input id="cloud-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={200} aria-invalid={error !== null} className={FIELD} />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="submit" disabled={busy} className={PRIMARY}>
              {t('Se connecter')}
            </button>
            <button type="button" disabled={busy} onClick={() => void signUp(mail, password).then((ok) => ok && setPassword(''))} className={SECONDARY}>
              {t('Créer un compte')}
            </button>
          </div>
        </form>
      )}
      <p role="status" className="mt-2 min-h-5 text-sm text-muted">
        {info}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-3">
        <Switch
          checked={usageStats}
          onChange={setUsageStats}
          label={t("Statistiques d'usage anonymes")}
          description={t("Envoie quelques événements (panneau ouvert, navigation lancée…) pour améliorer l'application. Jamais de position, de parcours, de nom ni de photo. Désactivé par défaut.")}
        />
      </div>
    </PanelSection>
  );
}
