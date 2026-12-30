import { BellRing, Clock, ShieldAlert, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useNow } from '@/app/useNow';
import { Panel } from '@/components/Panel';
import { Switch } from '@/components/Switch';
import { phonePlaceholder } from '@/features/country/countries';
import { useGpsStore } from '@/features/gps/gpsStore';
import { startGps } from '@/features/gps/gpsService';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { t } from '@/i18n/i18n';
import { useLanguage } from '@/i18n/useLanguage';
import { cleanPhone, nextTimeOfDay } from './alertMessage';
import { IMPACT_G, type Sensitivity } from './crash';
import { requestMotionAccess, setReturnBy, sosNow, TEST_COUNTDOWN_MS, triggerAlert, unlockAudio } from './safetyController';
import { useSafetyStore } from './safetyStore';

const FIELD = 'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';
const BUTTON = 'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function CrashSection() {
  const enabled = useSafetyStore((s) => s.crashEnabled);
  const sensitivity = useSafetyStore((s) => s.sensitivity);
  const gps = useGpsStore((s) => s.status);
  const [problem, setProblem] = useState<string | null>(null);
  const set = useSafetyStore.getState().set;

  const toggle = async (on: boolean) => {
    setProblem(null);
    if (!on) return set({ crashEnabled: false });
    unlockAudio();
    if (!(await requestMotionAccess())) {
      setProblem(t("Les capteurs de mouvement ne sont pas disponibles ou l'accès est refusé : la détection de chute ne peut pas fonctionner sur cet appareil."));
      return;
    }
    set({ crashEnabled: true });
    startGps();
  };

  return (
    <section className="space-y-2" aria-label={t('Détection de chute')}>
      <Switch
        checked={enabled}
        onChange={(on) => void toggle(on)}
        label={t('Détection de chute')}
        description={t("Un choc violent à vitesse de route suivi d'une immobilité lance un compte à rebours de 30 secondes, puis l'alarme.")}
      />
      {problem && (
        <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-danger">
          {problem}
        </p>
      )}
      {enabled && (
        <>
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">{t('Sensibilité')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(['standard', 'strict'] as Sensitivity[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={sensitivity === level}
                  onClick={() => set({ sensitivity: level })}
                  className={`${BUTTON} flex-col gap-0 ${sensitivity === level ? '!bg-accent text-accent-fg' : ''}`}
                >
                  <span>{level === 'standard' ? t('Standard') : t('Prudente')}</span>
                  <span className="text-xs font-normal">{t('choc à partir de {g} g', { g: String(IMPACT_G[level]).replace('.', ',') })}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">{t('« Prudente » déclenche moins de fausses alertes en tout-terrain très secoué, mais peut manquer une chute modérée.')}</p>
          </fieldset>
          {gps === 'off' && <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs">{t("La détection agit tant que le GPS est actif (navigation, enregistrement ou suivi de position).")}</p>}
        </>
      )}
    </section>
  );
}

function ContactSection() {
  const ownerName = useSafetyStore((s) => s.ownerName);
  const contactName = useSafetyStore((s) => s.contactName);
  const contactPhone = useSafetyStore((s) => s.contactPhone);
  const autoLive = useSafetyStore((s) => s.autoLive);
  const set = useSafetyStore.getState().set;
  const [phone, setPhone] = useState(contactPhone);
  const country = useSettingsStore((s) => s.country);
  const invalid = phone.trim() !== '' && cleanPhone(phone) === '';

  return (
    <section className="space-y-2" aria-label={t("Contact d'urgence")}>
      <h3 className="text-sm font-semibold">{t("Contact d'urgence")}</h3>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t('Votre nom (dans le message)')}</span>
        <input type="text" value={ownerName} maxLength={40} onChange={(e) => set({ ownerName: e.target.value })} className={FIELD} autoComplete="name" />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t('Nom du contact')}</span>
        <input type="text" value={contactName} maxLength={40} onChange={(e) => set({ contactName: e.target.value })} className={FIELD} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t('Téléphone du contact')}</span>
        <input
          type="tel"
          inputMode="tel"
          value={phone}
          placeholder={phonePlaceholder(country)}
          aria-invalid={invalid}
          onChange={(e) => {
            setPhone(e.target.value);
            set({ contactPhone: cleanPhone(e.target.value) });
          }}
          className={FIELD}
        />
      </label>
      {invalid && <p className="text-xs text-danger">{t('Numéro invalide : au moins 6 chiffres.')}</p>}
      <Switch
        checked={autoLive}
        onChange={(on) => set({ autoLive: on })}
        label={t("Suivi en direct automatique")}
        description={t("Quand l'alarme sonne, la position est partagée en direct : le message contient le lien.")}
      />
    </section>
  );
}

function TimerSection() {
  const returnBy = useSafetyStore((s) => s.returnBy);
  const now = useNow(15_000);
  const [time, setTime] = useState('');
  const invalid = time !== '' && nextTimeOfDay(time, now) === null;
  const inHours = (h: number) => setReturnBy(Date.now() + h * 3_600_000);

  return (
    <section className="space-y-2" aria-label={t('Minuterie de retour')}>
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Clock className="size-4 text-accent" aria-hidden="true" />
        {t('Minuterie de retour')}
      </h3>
      {returnBy !== null ? (
        <>
          <p className="rounded-2xl bg-surface-2 px-3 py-2 text-sm">
            {t('Retour annoncé à {time}.', { time: clock(returnBy) })}{' '}
            {returnBy > now ? t('Dans {min} min.', { min: Math.max(1, Math.round((returnBy - now) / 60_000)) }) : t('Heure dépassée.')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setReturnBy(Math.max(returnBy, Date.now()) + 30 * 60_000)} className={BUTTON}>
              {t('Encore 30 min')}
            </button>
            <button type="button" onClick={() => setReturnBy(null)} className={BUTTON}>
              {t('Je suis rentré')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-muted">{t("Annoncez quand vous comptez être rentré. Sans réponse à cette heure, l'alerte se prépare ; avec le suivi en direct, votre contact voit aussi l'heure dépassée.")}</p>
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 4].map((h) => (
              <button key={h} type="button" onClick={() => inHours(h)} className={BUTTON}>
                {t('Dans {h} h', { h })}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">{t('Heure de retour')}</span>
              <input type="time" value={time} aria-invalid={invalid} onChange={(e) => setTime(e.target.value)} className={FIELD} />
            </label>
            <button
              type="button"
              disabled={time === '' || invalid}
              onClick={() => {
                const at = nextTimeOfDay(time, Date.now());
                if (at !== null) setReturnBy(at);
              }}
              className={`${BUTTON} shrink-0 px-5 disabled:opacity-50`}
            >
              {t('Régler')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

// Sécurité : détection de chute, contact d'urgence, minuterie de retour et demande d'aide.
export default function SafetyPanel() {
  useLanguage();
  return (
    <Panel title={t('Sécurité')} peek>
      <div className="space-y-5">
        <CrashSection />
        <ContactSection />
        <TimerSection />
        <section className="space-y-2" aria-label={t("Demande d'aide")}>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                triggerAlert('manual', TEST_COUNTDOWN_MS, true);
              }}
              className={BUTTON}
            >
              <BellRing className="size-4" aria-hidden="true" />
              {t("Essayer l'alerte")}
            </button>
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                sosNow();
              }}
              className={`${BUTTON} font-semibold text-danger ring-2 ring-danger`}
            >
              <ShieldAlert className="size-4" aria-hidden="true" />
              {t('Demander de l’aide')}
            </button>
          </div>
        </section>
        <p role="note" className="flex gap-2 rounded-2xl bg-surface-2 px-3 py-2 text-xs">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
          <span>
            {t("Un site web ne tourne que si Groad reste ouvert, écran allumé : l'alerte automatique ne remplace ni un appareil de secours dédié, ni la prudence. Elle ne contacte jamais les secours toute seule ; le message ne part que sur votre toucher. En cas de doute, appelez le 112.")}
          </span>
        </p>
      </div>
    </Panel>
  );
}
