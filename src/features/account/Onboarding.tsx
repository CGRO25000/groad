import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, LocateFixed } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { Switch } from '@/components/Switch';
import { resourceOf } from '@/features/autonomy/autonomy';
import { countryOptions, currencyFor, emergencyNumbersFor, guessCountry } from '@/features/country/countries';
import { BODY_LABEL, canonicalMake, suggestMakes, suggestModels, type ModelChoice } from '@/features/garage/catalog';
import { SuggestInput } from '@/features/garage/SuggestInput';
import { vehiclePreview } from '@/features/garage/vehicleImages';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { ACTIVITY_ORDER, type Activity } from '@/features/routes/types';
import { isMotorized } from '@/features/routing/profiles';
import { THEME_LABELS, THEMES, type Theme } from '@/features/settings/theme';
import { getLanguage, LANGUAGES, setLanguage, type Language } from '@/i18n/i18n';
import { AccountError, MIN_PASSWORD_CHARS, REROUTE_CHOICES, cleanName, createProfile, startSession, type Profile, type ProfileSetup, type RerouteChoice } from './accounts';
import { Avatar } from './Avatar';
import type { GoogleIdentity } from './googleAuth';
import { createLock } from './password';
import { SERVICE_HOSTS } from './services';
import { FIELD, PRIMARY, SECONDARY, SECONDARY_AUTO } from './ui';

type Step = 'identity' | 'country' | 'vehicle' | 'navigation' | 'services';
type GpsState = 'idle' | 'asking' | 'granted' | 'denied' | 'unavailable';

// Aspect du véhicule proposé pour chaque type (même choix que le garage).
const PREVIEW_ICON = { '4x4': 'suv', moto: 'moto', quad: 'quad', vtt: 'bike', rando: 'arrow' } as const;

const COUNTRY_OPTIONS = countryOptions('fr');
const REROUTE_LABEL: Record<RerouteChoice, string> = { off: 'Jamais', ask: 'Demander', auto: 'Automatique' };
type ThemeChoice = Theme | 'auto';
const THEME_CHOICES: { id: ThemeChoice; label: string }[] = [...THEMES.map((id) => ({ id, label: THEME_LABELS[id] })), { id: 'auto', label: 'Auto' }];

function parseAmount(text: string, max: number): number | undefined {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : undefined;
}

// Choix unique en pastilles.
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={value === option.id}
            onClick={() => onChange(option.id)}
            className={`min-h-11 rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${value === option.id ? 'bg-accent text-accent-fg' : 'bg-surface-2 ring-1 ring-line'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepTitle({ heading, children }: { heading: RefObject<HTMLHeadingElement | null>; children: ReactNode }) {
  return (
    <h2 ref={heading} tabIndex={-1} className="text-xl font-bold outline-none">
      {children}
    </h2>
  );
}

interface Props {
  google?: GoogleIdentity;
  // Des données d'avant les profils existent sur cet appareil et peuvent être reprises.
  legacy: boolean;
  onCancel: () => void;
  onCreated: (profile: Profile) => void;
}

export function Onboarding({ google, legacy, onCancel, onCreated }: Props) {
  const [index, setIndex] = useState(0);
  const [name, setName] = useState(google?.name ?? '');
  const [lockOn, setLockOn] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [adopt, setAdopt] = useState(legacy);
  // Pays déduit de la langue de l'appareil (« fr-CH » donne la Suisse) : à confirmer ou corriger.
  const [country, setCountry] = useState(() => guessCountry(navigator.language) ?? '');
  const [language, setLanguageChoice] = useState<Language>(() => getLanguage());
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>('dark');
  const [activity, setActivity] = useState<Activity>('4x4');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [vehicleName, setVehicleName] = useState('');
  const [tank, setTank] = useState('');
  const [consumption, setConsumption] = useState('');
  const [avoid, setAvoid] = useState({ tolls: false, motorways: false });
  // Valeurs de départ des réglages de navigation : les mêmes que celles de l'application.
  const [nav, setNav] = useState({ voice: false, vibrate: true, keepAwake: true, view3d: true, warnings: true, dashboard: false, glove: false });
  const [reroute, setReroute] = useState<RerouteChoice>('ask');
  const [consents, setConsents] = useState({ routing: false, geocoding: false, osm: false, weather: false });
  const [usageStats, setUsageStats] = useState(false);
  const [gps, setGps] = useState<GpsState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // Les données reprises ont déjà leurs réglages et leur garage : seule l'identité est demandée.
  const steps: Step[] = adopt ? ['identity'] : ['identity', 'country', 'vehicle', 'navigation', 'services'];
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  const water = resourceOf(activity) === 'water';
  const allOn = Object.values(consents).every(Boolean);
  const knownMake = canonicalMake(activity, make);
  const makeText = cleanName(make);
  const vehicleLabel = [knownMake ?? makeText, cleanName(model)].filter(Boolean).join(' ');

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  const identityProblem = (): string | null => {
    if (!cleanName(name)) return 'Indiquez votre prénom ou un pseudo.';
    if (!google && lockOn && password.length < MIN_PASSWORD_CHARS) return `Le mot de passe doit compter au moins ${MIN_PASSWORD_CHARS} caractères.`;
    return null;
  };

  const askGps = () => {
    if (!('geolocation' in navigator)) {
      setGps('unavailable');
      return;
    }
    setGps('asking');
    navigator.geolocation.getCurrentPosition(
      () => setGps('granted'),
      (e) => setGps(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { timeout: 12_000, maximumAge: 60_000 },
    );
  };

  const finish = async () => {
    setBusy(true);
    try {
      const lock = !google && lockOn ? await createLock(password) : undefined;
      const motorized = isMotorized(activity);
      const setup: ProfileSetup | undefined = adopt
        ? undefined
        : {
            country: country || undefined,
            activity,
            make: knownMake ?? (makeText || undefined),
            model: cleanName(model) || undefined,
            vehicleName: cleanName(vehicleName) || undefined,
            tankL: parseAmount(tank, 2000),
            consumption: parseAmount(consumption, 100),
            routingConsent: consents.routing,
            geocodingConsent: consents.geocoding,
            geocodingConsentVersion: 2,
            osmConsent: consents.osm,
            weatherConsent: consents.weather,
            theme: themeChoice === 'auto' ? 'dark' : themeChoice,
            themeAuto: themeChoice === 'auto',
            gloveMode: nav.glove,
            avoidTolls: motorized && avoid.tolls,
            avoidMotorways: motorized && avoid.motorways,
            navVoice: nav.voice,
            navVibrate: nav.vibrate,
            keepAwake: nav.keepAwake,
            nav3d: nav.view3d,
            navWarnings: nav.warnings,
            navDashboard: nav.dashboard,
            rerouteMode: reroute,
            usageStats,
          };
      const profile = createProfile(localStorage, {
        name,
        provider: google ? 'google' : 'local',
        email: google?.email,
        picture: google?.picture,
        googleSub: google?.sub,
        lock,
        setup,
        adoptLegacy: adopt,
      });
      startSession(localStorage, profile.id);
      if (!adopt && language !== getLanguage()) await setLanguage(language);
      onCreated(profile);
    } catch (e) {
      setError(e instanceof AccountError ? e.message : 'Impossible de créer le profil.');
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = step === 'identity' ? identityProblem() : null;
    setError(problem);
    if (problem || busy) return;
    if (last) void finish();
    else setIndex(index + 1);
  };

  const back = () => {
    setError(null);
    if (index === 0) onCancel();
    else setIndex(index - 1);
  };

  const setAll = (value: boolean) => setConsents({ routing: value, geocoding: value, osm: value, weather: value });
  const toggle = (key: keyof typeof nav) => (value: boolean) => setNav({ ...nav, [key]: value });

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div>
        <p className="text-sm text-muted">
          Étape {index + 1} sur {steps.length}
        </p>
        <div aria-hidden="true" className="mt-1.5 flex gap-1.5">
          {steps.map((s, i) => (
            <span key={s} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i <= index ? 'bg-accent' : 'bg-line'}`} />
          ))}
        </div>
      </div>

      {step === 'identity' && (
        <div key="identity" className="animate-step space-y-4">
          <div>
            <StepTitle heading={heading}>{google ? 'Bienvenue sur Groad' : 'Faisons connaissance'}</StepTitle>
            <p className="mt-1 text-sm text-muted">{google ? 'Vérifiez votre nom.' : 'Un prénom ou un pseudo suffit.'}</p>
          </div>
          {google && (
            <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3 ring-1 ring-line">
              <Avatar name={google.name} picture={google.picture} size={44} />
              <div className="min-w-0">
                <p className="text-sm font-medium">Compte Google</p>
                <p className="truncate text-sm text-muted">{google.email ?? 'Adresse non communiquée'}</p>
              </div>
            </div>
          )}
          <div>
            <label htmlFor="profile-name" className="mb-1 block text-sm font-medium">
              Votre nom
            </label>
            <input
              id="profile-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              autoComplete="nickname"
              placeholder="Prénom ou pseudo"
              aria-invalid={error !== null && !cleanName(name)}
              className={FIELD}
            />
          </div>
          {!google && (
            <div className="space-y-3">
              <Switch checked={lockOn} onChange={setLockOn} label="Verrouiller avec un mot de passe" description="Facultatif." />
              {lockOn && (
                <div>
                  <label htmlFor="profile-password" className="mb-1 block text-sm font-medium">
                    Mot de passe ({MIN_PASSWORD_CHARS} caractères minimum)
                  </label>
                  <div className="relative">
                    <input
                      id="profile-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      aria-invalid={error !== null && password.length < MIN_PASSWORD_CHARS}
                      className={`${FIELD} pr-14`}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute top-0 right-0 grid size-12 place-items-center rounded-2xl text-muted focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      {showPassword ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
                    </button>
                  </div>
                  <p className="mt-1 text-sm text-muted">Non récupérable : notez-le.</p>
                </div>
              )}
            </div>
          )}
          {legacy && <Switch checked={adopt} onChange={setAdopt} label="Reprendre mes parcours existants" description="Version précédente de cet appareil." />}
        </div>
      )}

      {step === 'country' && (
        <div key="country" className="animate-step space-y-4">
          <StepTitle heading={heading}>D'où venez-vous ?</StepTitle>
          <div>
            <label htmlFor="profile-country" className="mb-1 block text-sm font-medium">
              Pays d'origine
            </label>
            <select id="profile-country" value={country} onChange={(e) => setCountry(e.target.value)} className={FIELD}>
              <option value="">Autre pays ou non précisé</option>
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            <ul aria-live="polite" aria-label="Numéros d'urgence" className="mt-2 space-y-0.5 text-sm text-muted">
              {emergencyNumbersFor(country || null).map((n) => (
                <li key={n.number}>
                  <span className="font-semibold text-fg tabular-nums">{n.number}</span> {n.label}
                </li>
              ))}
            </ul>
            {country && <p className="mt-1 text-sm text-muted">Devise des budgets de voyage : {currencyFor(country)}</p>}
          </div>
          <Choice label="Langue" value={language} options={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))} onChange={setLanguageChoice} />
          <Choice label="Thème" value={themeChoice} options={THEME_CHOICES} onChange={setThemeChoice} />
        </div>
      )}

      {step === 'vehicle' && (
        <div key="vehicle" className="animate-step space-y-4">
          <StepTitle heading={heading}>Comment roulez-vous ?</StepTitle>
          <div role="radiogroup" aria-label="Type de véhicule" className="grid grid-cols-2 gap-2">
            {ACTIVITY_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={activity === id}
                onClick={() => {
                  if (id === activity) return;
                  setActivity(id);
                  setMake('');
                  setModel('');
                }}
                className={`flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl bg-surface-2 p-3 ring-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  activity === id ? 'ring-accent' : 'ring-transparent hover:ring-line'
                }`}
              >
                <img src={vehiclePreview(PREVIEW_ICON[id], '#ff8a1f')} width={44} height={44} alt="" aria-hidden="true" />
                <span className="text-sm font-semibold">{ACTIVITY_INFO[id].label}</span>
              </button>
            ))}
          </div>
          <SuggestInput label="Marque" value={make} onChange={setMake} onPick={(picked: string) => setMake(picked)} suggest={(query) => suggestMakes(activity, query)} textOf={(picked) => picked} />
          <SuggestInput<ModelChoice>
            label="Modèle"
            value={model}
            onChange={setModel}
            onPick={(choice) => {
              setMake(choice.make);
              setModel(choice.model);
            }}
            suggest={(query) => suggestModels(activity, make, query)}
            textOf={(choice) => (knownMake ? choice.model : `${choice.make} ${choice.model}`)}
            detailOf={(choice) => BODY_LABEL[choice.kind]}
          />
          <div>
            <label htmlFor="vehicle-name" className="mb-1 block text-sm font-medium">
              Nom du véhicule <span className="font-normal text-muted">(facultatif)</span>
            </label>
            <input id="vehicle-name" value={vehicleName} onChange={(e) => setVehicleName(e.target.value)} maxLength={40} placeholder={vehicleLabel || 'Mon Jimny, ma KTM…'} className={FIELD} />
          </div>
          {isMotorized(activity) && (
            <div role="group" aria-label="À éviter par défaut" className="space-y-2">
              <p className="text-sm font-medium">À éviter par défaut</p>
              <Switch checked={avoid.tolls} onChange={(tolls) => setAvoid({ ...avoid, tolls })} label="Péages" />
              <Switch checked={avoid.motorways} onChange={(motorways) => setAvoid({ ...avoid, motorways })} label="Autoroutes" />
            </div>
          )}
          <details className="rounded-2xl bg-surface-2 ring-1 ring-line">
            <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent">Autonomie (facultatif)</summary>
            <div className="space-y-3 px-4 pb-4">
              <div>
                <label htmlFor="vehicle-tank" className="mb-1 block text-sm font-medium">
                  {water ? 'Réserve d\u2019eau (L)' : 'Réservoir (L)'}
                </label>
                <input id="vehicle-tank" inputMode="decimal" value={tank} onChange={(e) => setTank(e.target.value)} placeholder={water ? '2' : '60'} className={FIELD} />
              </div>
              <div>
                <label htmlFor="vehicle-consumption" className="mb-1 block text-sm font-medium">
                  {water ? 'Consommation d\u2019eau (L/h)' : 'Consommation (L/100 km)'}
                </label>
                <input
                  id="vehicle-consumption"
                  inputMode="decimal"
                  value={consumption}
                  onChange={(e) => setConsumption(e.target.value)}
                  placeholder={water ? '0,5' : '9'}
                  className={FIELD}
                />
              </div>
            </div>
          </details>
        </div>
      )}

      {step === 'navigation' && (
        <div key="navigation" className="animate-step space-y-4">
          <StepTitle heading={heading}>En navigation</StepTitle>
          <div className="space-y-2">
            <Switch checked={nav.voice} onChange={toggle('voice')} label="Annonces vocales" />
            <Switch checked={nav.vibrate} onChange={toggle('vibrate')} label="Vibrations" />
            <Switch checked={nav.keepAwake} onChange={toggle('keepAwake')} label="Écran toujours allumé" />
            <Switch checked={nav.view3d} onChange={toggle('view3d')} label="Vue 3D" />
            <Switch checked={nav.warnings} onChange={toggle('warnings')} label="Alertes de passages difficiles" />
            <Switch checked={nav.dashboard} onChange={toggle('dashboard')} label="Tableau de bord" />
            <Switch checked={nav.glove} onChange={toggle('glove')} label="Mode gants / véhicule" />
          </div>
          <Choice label="Si je quitte le parcours" value={reroute} options={REROUTE_CHOICES.map((id) => ({ id, label: REROUTE_LABEL[id] }))} onChange={setReroute} />
        </div>
      )}

      {step === 'services' && (
        <div key="services" className="animate-step space-y-4">
          <div>
            <StepTitle heading={heading}>Vos données, vos choix</StepTitle>
            <p className="mt-1 text-sm text-muted">Parcours et traces restent sur l'appareil. Un service tiers ne reçoit rien sans votre accord (modifiable dans les Réglages).</p>
          </div>
          <div className="rounded-2xl bg-surface-2 p-4 ring-1 ring-line">
            <p className="font-medium">Position GPS</p>
            <button type="button" onClick={askGps} disabled={gps === 'asking' || gps === 'granted'} className={`${SECONDARY} mt-2`}>
              {gps === 'granted' ? <Check className="size-5 text-accent" aria-hidden="true" /> : <LocateFixed className="size-5" aria-hidden="true" />}
              {gps === 'granted' ? 'Position autorisée' : gps === 'asking' ? 'En attente de votre réponse…' : 'Autoriser la position'}
            </button>
            {gps === 'denied' && <p role="status" className="mt-2 text-sm text-danger">Refusée : à autoriser dans les réglages du site.</p>}
            {gps === 'unavailable' && <p role="status" className="mt-2 text-sm text-muted">Position introuvable pour l'instant.</p>}
          </div>
          <div className="space-y-2">
            <Switch checked={consents.routing} onChange={(routing) => setConsents({ ...consents, routing })} label="Itinéraire automatique" description={`Points du parcours envoyés à ${SERVICE_HOSTS.routing}.`} />
            <Switch
              checked={consents.geocoding}
              onChange={(geocoding) => setConsents({ ...consents, geocoding })}
              label="Recherche d'adresse"
              description={`Texte saisi envoyé à ${SERVICE_HOSTS.geocoding}, ${SERVICE_HOSTS.geocodingExact} (adresse exacte) ou ${SERVICE_HOSTS.geocodingFallback} (villes).`}
            />
            <Switch checked={consents.osm} onChange={(osm) => setConsents({ ...consents, osm })} label="Analyse des traces enregistrées" description={`Tracé simplifié envoyé à ${SERVICE_HOSTS.osm}.`} />
            <Switch checked={consents.weather} onChange={(weather) => setConsents({ ...consents, weather })} label="Météo d'un parcours" description={`Coordonnées arrondies envoyées à ${SERVICE_HOSTS.weather}.`} />
            <button type="button" onClick={() => setAll(!allOn)} className="min-h-11 w-full rounded-2xl text-sm font-medium text-accent focus-visible:outline-2 focus-visible:outline-accent">
              {allOn ? 'Tout désactiver' : 'Tout activer (recommandé)'}
            </button>
            <Switch checked={usageStats} onChange={setUsageStats} label="Statistiques d'usage anonymes" description="Jamais de position ni de contenu." />
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <div className="sticky bottom-0 -mx-5 -mb-5 flex gap-3 rounded-b-3xl bg-surface px-5 pt-3 pb-5">
        <button type="button" onClick={back} disabled={busy} className={`${SECONDARY_AUTO} shrink-0`}>
          <ArrowLeft className="size-5" aria-hidden="true" />
          {index === 0 ? 'Annuler' : 'Retour'}
        </button>
        <button type="submit" disabled={busy} className={PRIMARY}>
          {last ? (busy ? 'Création…' : 'Terminer') : 'Continuer'}
          {last ? <Check className="size-5" aria-hidden="true" /> : <ArrowRight className="size-5" aria-hidden="true" />}
        </button>
      </div>
    </form>
  );
}
