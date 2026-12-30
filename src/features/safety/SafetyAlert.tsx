import { BellRing, Copy, MessageCircle, MessageSquareText, Phone, Share2, ShieldCheck } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNow } from '@/app/useNow';
import { useToastStore } from '@/components/toastStore';
import { getLanguage, t } from '@/i18n/i18n';
import { useLanguage } from '@/i18n/useLanguage';
import { countryName, countryOf, emergencyNumbersFor } from '@/features/country/countries';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { smsUrl, whatsappUrl } from './alertMessage';
import { alertTitle, currentAlertText, dismissAlert, snoozeTimer } from './safetyController';
import { useSafetyStore } from './safetyStore';

const BUTTON = 'flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-4 text-base font-semibold focus-visible:outline-2 focus-visible:outline-accent';

// Plein écran : on doit pouvoir répondre d'un toucher, gants aux mains, ou donner à un passant le moyen d'appeler les secours.
export default function SafetyAlert() {
  useLanguage();
  const alert = useSafetyStore((s) => s.alert)!;
  const contactName = useSafetyStore((s) => s.contactName);
  const contactPhone = useSafetyStore((s) => s.contactPhone);
  const country = useSettingsStore((s) => s.country);
  const now = useNow(250);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    okRef.current?.focus();
  }, [alert.phase]);

  const seconds = Math.max(0, Math.ceil((alert.deadline - now) / 1000));
  const alarm = alert.phase === 'alarm';
  const text = alarm ? currentAlertText(alert.reason) : '';
  const toast = useToastStore.getState().push;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ kind: 'success', message: t('Message copié.') });
    } catch {
      toast({ kind: 'error', message: t('Copie impossible : utilisez Partager ou SMS.') });
    }
  };

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="safety-title" aria-describedby="safety-desc" className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 p-4">
      <div className={`w-full max-w-md space-y-4 rounded-3xl bg-surface p-5 text-fg shadow-2xl ring-2 ${alarm ? 'ring-danger' : 'ring-accent'}`}>
        <div className="flex items-center gap-3">
          <BellRing className={`size-8 shrink-0 ${alarm ? 'animate-pulse text-danger' : 'text-accent'}`} aria-hidden="true" />
          <h2 id="safety-title" className="text-xl font-bold">
            {alertTitle(alert.reason)}
            {alert.test && ` (${t('essai')})`}
          </h2>
        </div>

        {!alarm ? (
          <>
            <p id="safety-desc" className="text-base">
              {alert.reason === 'timer' ? t("Vous deviez être rentré. Tout va bien ?") : t('Un choc violent a été détecté, puis plus aucun mouvement. Tout va bien ?')}
            </p>
            <p role="timer" aria-live="off" className="text-center text-5xl font-bold tabular-nums">
              {seconds} s
            </p>
            <p className="text-center text-sm text-muted">{t("Sans réponse, l'alarme sonne et le message d'alerte est préparé.")}</p>
            <button ref={okRef} type="button" onClick={dismissAlert} className="flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-lg font-bold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <ShieldCheck className="size-6" aria-hidden="true" />
              {alert.reason === 'timer' ? t('Je suis rentré') : t('Je vais bien')}
            </button>
            {alert.reason === 'timer' && (
              <button type="button" onClick={() => snoozeTimer(30 * 60_000)} className={`${BUTTON} w-full`}>
                {t('Encore 30 minutes')}
              </button>
            )}
          </>
        ) : (
          <>
            <p id="safety-desc" className="text-base">
              {t("Alerte prête. Appelez les secours si besoin, et prévenez votre contact : le message contient votre position.")}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {emergencyNumbersFor(country).map((n) => (
                <a key={n.number} href={`tel:${n.number}`} className={`${BUTTON} flex-col gap-0 text-danger ring-2 ring-danger`}>
                  <span className="flex items-center gap-2 text-lg">
                    <Phone className="size-5" aria-hidden="true" />
                    {n.number}
                  </span>
                  <span className="text-xs font-medium">{t(n.label)}</span>
                </a>
              ))}
            </div>
            {countryOf(country) && (
              <p className="text-center text-xs text-muted">
                {t('Numéros pour : {country}. Modifiable dans Paramètres › Pays.', { country: countryName(country!, getLanguage()) })}
              </p>
            )}
            {contactPhone && (
              <div className="grid grid-cols-2 gap-2">
                <a href={`tel:${contactPhone}`} className={`${BUTTON} col-span-2`}>
                  <Phone className="size-5" aria-hidden="true" />
                  {t('Appeler {name}', { name: contactName || contactPhone })}
                </a>
                <a href={smsUrl(contactPhone, text)} className={BUTTON}>
                  <MessageSquareText className="size-5" aria-hidden="true" />
                  SMS
                </a>
                <a href={whatsappUrl(contactPhone, text)} target="_blank" rel="noopener noreferrer" className={BUTTON}>
                  <MessageCircle className="size-5" aria-hidden="true" />
                  WhatsApp
                </a>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              {typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.share({ title: 'Groad', text }).catch(() => {});
                  }}
                  className={BUTTON}
                >
                  <Share2 className="size-5" aria-hidden="true" />
                  {t('Partager…')}
                </button>
              )}
              <button type="button" onClick={() => void copy()} className={BUTTON}>
                <Copy className="size-5" aria-hidden="true" />
                {t('Copier le message')}
              </button>
            </div>
            <pre tabIndex={0} role="region" aria-label={t("Message d'alerte")} className="max-h-32 overflow-auto rounded-xl bg-surface-2 p-3 text-xs whitespace-pre-wrap focus-visible:outline-2 focus-visible:outline-accent">{text}</pre>
            <button ref={okRef} type="button" onClick={dismissAlert} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-base font-bold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <ShieldCheck className="size-5" aria-hidden="true" />
              {t('Arrêter l’alarme, je vais bien')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
