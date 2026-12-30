import { Moon, MoonStar, Sun, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Panel, PanelSection } from '@/components/Panel';
import { Switch } from '@/components/Switch';
import { useUiStore } from '@/app/uiStore';
import { activeVehicle, useGarageStore } from '@/features/garage/garageStore';
import { DEFAULT_ROUTER_URL, isValidRouterUrl, normalizeRouterUrl } from '@/features/routing/brouter';
import { OVERPASS_HOST } from '@/features/analysis/endpoint';
import { EXACT_GEOCODER_HOST, FALLBACK_GEOCODER_HOST, GEOCODER_HOST } from '@/features/geocoding/photon';
import { WEATHER_HOST } from '@/features/weather/openMeteo';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { ACTIVITY_ORDER } from '@/features/routes/types';
import { useOfflineModeStore } from '@/features/offline/offlineMode';
import { BackupSection } from '@/features/backup/BackupSection';
import { SyncSection } from '@/features/sync/SyncSection';
import { CloudSection } from '@/features/cloud/CloudSection';
import { CountrySection } from '@/features/country/CountrySection';
import { BatterySection, CrashReportSection, LanguageSection } from './ExtraSections';
import { AccountSection } from '@/features/account/AccountSection';
import { AboutSection } from './AboutSection';
import { CalibrationSection } from '@/features/calibration/CalibrationSection';
import { OFF_ROUTE_CHOICES, RECORD_STEP_CHOICES, REROUTE_MODES, useSettingsStore, type RerouteMode } from './settingsStore';
import { THEMES, THEME_LABELS, type Theme } from './theme';
import { t } from '@/i18n/i18n';

const THEME_ICONS: Record<Theme, LucideIcon> = { light: Sun, dark: Moon, night: MoonStar };

const REROUTE_LABEL: Record<RerouteMode, string> = { off: 'Jamais', ask: 'Demander', auto: 'Automatique' };

interface ChoicesProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  format: (value: T) => string;
}

function Choices<T extends string | number>({ label, value, options, onChange, format }: ChoicesProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={`min-h-11 min-w-[4.5rem] flex-1 rounded-2xl px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${
            value === option ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg'
          }`}
        >
          {format(option)}
        </button>
      ))}
    </div>
  );
}

function RouterUrlField() {
  const routerUrl = useSettingsStore((s) => s.routerUrl);
  const setRouterUrl = useSettingsStore((s) => s.setRouterUrl);
  const [draft, setDraft] = useState(routerUrl);
  const valid = isValidRouterUrl(draft);

  return (
    <div className="mt-3">
      <label htmlFor="router-url" className="mb-1 block text-sm font-medium">
        Serveur BRouter
      </label>
      <div className="flex gap-2">
        <input
          id="router-url"
          type="url"
          inputMode="url"
          value={draft}
          aria-invalid={!valid}
          onChange={(e) => {
            setDraft(e.target.value);
            if (isValidRouterUrl(e.target.value)) setRouterUrl(normalizeRouterUrl(e.target.value));
          }}
          className="min-h-11 min-w-0 flex-1 rounded-2xl bg-surface-2 px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent aria-invalid:ring-2 aria-invalid:ring-danger"
        />
        <button
          type="button"
          onClick={() => {
            setDraft(DEFAULT_ROUTER_URL);
            setRouterUrl(DEFAULT_ROUTER_URL);
          }}
          className="shrink-0 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
        >
          Par défaut
        </button>
      </div>
      {!valid && <p className="mt-1 text-sm text-danger">Adresse http(s) invalide.</p>}
    </div>
  );
}

export default function SettingsPanel() {
  const theme = useSettingsStore((s) => s.theme);
  const themeAuto = useSettingsStore((s) => s.themeAuto);
  const setThemeAuto = useSettingsStore((s) => s.setThemeAuto);
  const gloveMode = useSettingsStore((s) => s.gloveMode);
  const systemTextSize = useSettingsStore((s) => s.systemTextSize);
  const keepAwake = useSettingsStore((s) => s.keepAwake);
  const routingConsent = useSettingsStore((s) => s.routingConsent);
  const geocodingConsent = useSettingsStore((s) => s.geocodingConsent);
  const osmConsent = useSettingsStore((s) => s.osmConsent);
  const weatherConsent = useSettingsStore((s) => s.weatherConsent);
  const offRouteM = useSettingsStore((s) => s.offRouteM);
  const recordStepM = useSettingsStore((s) => s.recordStepM);
  const navVoice = useSettingsStore((s) => s.navVoice);
  const navVibrate = useSettingsStore((s) => s.navVibrate);
  const nav3d = useSettingsStore((s) => s.nav3d);
  const tapAddsPoints = useSettingsStore((s) => s.tapAddsPoints);
  const defaultActivity = useSettingsStore((s) => s.defaultActivity);
  const avoidTolls = useSettingsStore((s) => s.avoidTolls);
  const avoidMotorways = useSettingsStore((s) => s.avoidMotorways);
  const rerouteMode = useSettingsStore((s) => s.rerouteMode);
  const navDimMap = useSettingsStore((s) => s.navDimMap);
  const navWarnings = useSettingsStore((s) => s.navWarnings);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const setGloveMode = useSettingsStore((s) => s.setGloveMode);
  const setSystemTextSize = useSettingsStore((s) => s.setSystemTextSize);
  const setKeepAwake = useSettingsStore((s) => s.setKeepAwake);
  const setRoutingConsent = useSettingsStore((s) => s.setRoutingConsent);
  const setGeocodingConsent = useSettingsStore((s) => s.setGeocodingConsent);
  const setOsmConsent = useSettingsStore((s) => s.setOsmConsent);
  const setWeatherConsent = useSettingsStore((s) => s.setWeatherConsent);
  const setOffRouteM = useSettingsStore((s) => s.setOffRouteM);
  const setRecordStepM = useSettingsStore((s) => s.setRecordStepM);
  const setNavVoice = useSettingsStore((s) => s.setNavVoice);
  const setNavVibrate = useSettingsStore((s) => s.setNavVibrate);
  const setNav3d = useSettingsStore((s) => s.setNav3d);
  const setTapAddsPoints = useSettingsStore((s) => s.setTapAddsPoints);
  const setDefaultActivity = useSettingsStore((s) => s.setDefaultActivity);
  const setAvoidTolls = useSettingsStore((s) => s.setAvoidTolls);
  const setAvoidMotorways = useSettingsStore((s) => s.setAvoidMotorways);
  const setRerouteMode = useSettingsStore((s) => s.setRerouteMode);
  const setNavDimMap = useSettingsStore((s) => s.setNavDimMap);
  const setNavWarnings = useSettingsStore((s) => s.setNavWarnings);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const vehicle = useGarageStore(activeVehicle);
  const vehicleCount = useGarageStore((s) => s.vehicles.length);
  const offlineMode = useOfflineModeStore((s) => s.on);
  const setOfflineMode = useOfflineModeStore((s) => s.setOn);

  return (
    <Panel title={t('Paramètres')}>
      <AccountSection />

      <LanguageSection />
<CountrySection />

      <PanelSection title={t('Thème')}>
        <div role="radiogroup" aria-label={t('Thème')} className="grid grid-cols-3 gap-2">
          {THEMES.map((id) => {
            const Icon = THEME_ICONS[id];
            const selected = theme === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setTheme(id)}
                className={`flex flex-col items-center gap-1.5 rounded-2xl bg-surface-2 py-3 ring-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  selected ? 'ring-accent' : 'ring-transparent hover:ring-line'
                }`}
              >
                <Icon className={`size-6 ${selected ? 'text-accent' : 'text-muted'}`} />
                <span className="text-sm font-medium">{THEME_LABELS[id]}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-2">
          <Switch
            checked={themeAuto}
            onChange={setThemeAuto}
            label={t('Thème nuit après le coucher du soleil')}
            description={t('Calculé sur l\'appareil d\'après la date et la position (GPS ou zone affichée) : rien n\'est envoyé.')}
          />
        </div>
      </PanelSection>

      <PanelSection title={t('Ergonomie')}>
        <Switch checked={gloveMode} onChange={setGloveMode} label={t('Mode gants / véhicule')} />
        <div className="mt-2">
          <Switch
            checked={systemTextSize}
            onChange={setSystemTextSize}
            label={t('Suivre la taille de texte du téléphone')}
            description={t('Désactivé : l\'interface garde la même taille sur tous les téléphones. Activez-le si vous avez réglé une grande police dans les paramètres d\'accessibilité.')}
          />
        </div>
      </PanelSection>

      <PanelSection title={t('GPS')}>
        <Switch
          checked={keepAwake}
          onChange={setKeepAwake}
          label={t('Garder l\'écran allumé')}
          description={t('Le GPS s\'arrête si l\'écran se verrouille.')}
        />
      </PanelSection>

      <BatterySection />

      <PanelSection title={t('Hors ligne')}>
        <Switch
          checked={offlineMode}
          onChange={setOfflineMode}
          label={t('Mode hors ligne')}
          description={t('N\'interroge aucun service en ligne : seules les cartes téléchargées (détail d\'un parcours, Carte hors ligne) s\'affichent. Navigation, GPS et parcours enregistrés fonctionnent ; calcul d\'itinéraire, recherche d\'adresse et analyse sont indisponibles.')}
        />
      </PanelSection>

      <PanelSection title={t('Itinéraire automatique')}>
        <Switch
          checked={routingConsent}
          onChange={setRoutingConsent}
          label={t('Calcul d\'itinéraire en ligne')}
          description={t('Envoie les points du parcours au serveur d\'itinéraire.')}
        />
        <RouterUrlField />
      </PanelSection>

      <PanelSection title={t('Création de parcours')}>
        <Choices
          label={t('Véhicule par défaut')}
          value={defaultActivity}
          options={ACTIVITY_ORDER}
          onChange={setDefaultActivity}
          format={(id) => ACTIVITY_INFO[id].label}
        />
        <div className="mt-3">
          <Switch checked={tapAddsPoints} onChange={setTapAddsPoints} label={t('Poser des points en touchant la carte')} />
        </div>
        <div className="mt-3">
          <Switch
            checked={avoidTolls}
            onChange={setAvoidTolls}
            label={t('Éviter les péages')}
            description={t('Véhicules à moteur : valeur proposée aux nouveaux parcours et trajets rapides, modifiable pour chacun. Un péage reste emprunté si aucune autre voie n\'existe.')}
          />
        </div>
        <div className="mt-3">
          <Switch checked={avoidMotorways} onChange={setAvoidMotorways} label={t('Éviter les autoroutes')} />
        </div>
      </PanelSection>

      <PanelSection title={t('Services en ligne')}>
        <Switch
          checked={geocodingConsent}
          onChange={setGeocodingConsent}
          label={t('Recherche d\'adresse en ligne')}
          description={`Envoie le texte saisi à ${GEOCODER_HOST}, ou à ${EXACT_GEOCODER_HOST} pour une adresse exacte, et en dernier secours à ${FALLBACK_GEOCODER_HOST} pour les villes.`}
        />
        <div className="mt-2">
          <Switch
            checked={osmConsent}
            onChange={setOsmConsent}
            label={t('Analyse des traces enregistrées')}
            description={`Envoie le tracé simplifié à ${OVERPASS_HOST}. La recherche de lieux n'en a pas besoin : elle lit les tuiles de la carte.`}
          />
        </div>
        <div className="mt-2">
          <Switch
            checked={weatherConsent}
            onChange={setWeatherConsent}
            label={t('Météo d\'un parcours')}
            description={`Envoie quelques coordonnées du parcours (arrondies à 1 km environ) à ${WEATHER_HOST}. Ni le nom, ni les horaires. Le lever et le coucher du soleil se calculent sur l'appareil, sans envoi.`}
          />
        </div>
      </PanelSection>

      <PanelSection title={t('Garage')}>
        <button
          type="button"
          onClick={() => useUiStore.getState().togglePanel('garage')}
          className="min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
        >
          {vehicle ? `Actif : ${vehicle.name}` : vehicleCount > 0 ? 'Gérer mes véhicules' : 'Ajouter mon véhicule'}
        </button>
      </PanelSection>

      <PanelSection title={t('Enregistrement')}>
        <p className="mb-2 text-sm text-muted">Distance entre deux points</p>
        <Choices
          label={t('Distance minimale entre deux points')}
          value={recordStepM}
          options={RECORD_STEP_CHOICES}
          onChange={setRecordStepM}
          format={(v) => `${v} m`}
        />
      </PanelSection>

      <PanelSection title={t('Navigation')}>
        <p className="mb-2 text-sm text-muted">Alerte de sortie de parcours</p>
        <Choices
          label={t('Seuil de sortie de parcours')}
          value={offRouteM}
          options={OFF_ROUTE_CHOICES}
          onChange={setOffRouteM}
          format={(v) => `${v} m`}
        />
        <div className="mt-3 space-y-2">
          <p className="text-sm text-muted">Recalcul en cas de sortie</p>
          <Choices
            label={t('Recalcul en cas de sortie de parcours')}
            value={rerouteMode}
            options={REROUTE_MODES}
            onChange={setRerouteMode}
            format={(m) => REROUTE_LABEL[m]}
          />
          <Switch checked={navWarnings} onChange={setNavWarnings} label={t('Points d\'attention')} description={t('Passages difficiles, arrivée de nuit et coucher du soleil, météo du parcours si elle est autorisée.')} />
          <Switch checked={navDimMap} onChange={setNavDimMap} label={t('Atténuer les autres routes')} />
          <Switch checked={nav3d} onChange={setNav3d} label={t('Navigation en 3D')} />
          <Switch checked={navVibrate} onChange={setNavVibrate} label={t('Vibration')} />
          {canSpeak && <Switch checked={navVoice} onChange={setNavVoice} label={t('Annonces vocales')} />}
        </div>
      </PanelSection>

      <CalibrationSection />

      <BackupSection />

      <SyncSection />

      <CloudSection />

      <CrashReportSection />

      <PanelSection title={t('Confidentialité')}>
        <p className="text-sm text-muted">
          Position, traces, parcours et réglages restent sur cet appareil, dans l'espace de votre profil : rien n'est envoyé à un serveur sans votre accord. Seuls les services autorisés
          ci-dessus reçoivent des données ; les fonds de carte viennent de leurs fournisseurs. Le suivi en direct, que vous démarrez vous-même (Outils), envoie votre position au service de suivi du site jusqu'à l'arrêt du partage.
        </p>
      </PanelSection>

      <AboutSection />
    </Panel>
  );
}
