import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';
import { DEFAULT_ROUTER_URL } from '@/features/routing/brouter';
import type { Activity } from '@/features/routes/types';
import { normalizeActivity } from '@/features/routes/activities';
import type { Theme } from './theme';

// Seuils proposés dans les réglages.
export const OFF_ROUTE_CHOICES = [25, 50, 100, 200] as const;
export const RECORD_STEP_CHOICES = [3, 5, 10, 25] as const;

// Que faire quand on sort du parcours : rien, proposer un recalcul, ou recalculer tout seul.
export type RerouteMode = 'off' | 'ask' | 'auto';
export const REROUTE_MODES: RerouteMode[] = ['off', 'ask', 'auto'];

interface SettingsState {
  theme: Theme;
  // Passe en thème nuit après le coucher du soleil, là où l'on se trouve.
  themeAuto: boolean;
  gloveMode: boolean;
  // Suit le réglage « taille de police » du téléphone ; sinon l'interface garde la même taille partout.
  systemTextSize: boolean;
  keepAwake: boolean;
  // Accord pour envoyer les points d'un parcours au serveur d'itinéraire (aucun envoi sans lui).
  routingConsent: boolean;
  routerUrl: string;
  // Accord pour envoyer le texte saisi (et la zone affichée) au service de recherche d'adresse.
  geocodingConsent: boolean;
  // Accord pour envoyer le tracé d'une trace (simplifié) au service OpenStreetMap qui renvoie les voies voisines.
  osmConsent: boolean;
  // Accord pour envoyer quelques coordonnées du parcours (arrondies) au service de prévisions météo.
  weatherConsent: boolean;
  // Distance (m) au-delà de laquelle la navigation signale une sortie de parcours.
  offRouteM: number;
  // Distance minimale (m) entre deux points enregistrés.
  recordStepM: number;
  navVoice: boolean;
  navVibrate: boolean;
  // Vue 3D (relief et caméra inclinée) pendant la navigation.
  nav3d: boolean;
  // Toucher la carte pose un point dans l'éditeur (sinon : seulement pour le départ et l'arrivée).
  tapAddsPoints: boolean;
  // Véhicule proposé à la création d'un parcours (un véhicule actif du garage prime).
  defaultActivity: Activity;
  // Évitement proposé par défaut aux nouveaux parcours et trajets rapides (véhicules à moteur) ; réglable pour chacun.
  avoidTolls: boolean;
  avoidMotorways: boolean;
  // Accord pour envoyer des statistiques d'usage anonymes (jamais de position ni de contenu) au service en ligne.
  usageStats: boolean;
  // Pays d'origine (code ISO) : règle les numéros d'urgence, la devise des voyages et le point de départ de la carte.
  country: string | null;
  rerouteMode: RerouteMode;
  // Atténue les routes et chemins du fond de carte pendant la navigation, pour faire ressortir le parcours.
  navDimMap: boolean;
  // Signale à l'approche les passages difficiles, barrières et accès signalés.
  navWarnings: boolean;
  // Tableau de bord : vitesse, cap, altitude et arrivée en grand, boutons agrandis (lecture de loin, avec des gants).
  navDashboard: boolean;
  setTheme: (theme: Theme) => void;
  setThemeAuto: (themeAuto: boolean) => void;
  setGloveMode: (gloveMode: boolean) => void;
  setSystemTextSize: (systemTextSize: boolean) => void;
  setKeepAwake: (keepAwake: boolean) => void;
  setRoutingConsent: (routingConsent: boolean) => void;
  setRouterUrl: (routerUrl: string) => void;
  setGeocodingConsent: (geocodingConsent: boolean) => void;
  setOsmConsent: (osmConsent: boolean) => void;
  setWeatherConsent: (weatherConsent: boolean) => void;
  setOffRouteM: (offRouteM: number) => void;
  setRecordStepM: (recordStepM: number) => void;
  setNavVoice: (navVoice: boolean) => void;
  setNavVibrate: (navVibrate: boolean) => void;
  setNav3d: (nav3d: boolean) => void;
  setTapAddsPoints: (tapAddsPoints: boolean) => void;
  setDefaultActivity: (defaultActivity: Activity) => void;
  setAvoidTolls: (avoidTolls: boolean) => void;
  setAvoidMotorways: (avoidMotorways: boolean) => void;
  setUsageStats: (usageStats: boolean) => void;
  setCountry: (country: string | null) => void;
  setRerouteMode: (rerouteMode: RerouteMode) => void;
  setNavDimMap: (navDimMap: boolean) => void;
  setNavWarnings: (navWarnings: boolean) => void;
  setNavDashboard: (navDashboard: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'dark',
      themeAuto: false,
      gloveMode: false,
      systemTextSize: false,
      keepAwake: true,
      routingConsent: false,
      routerUrl: DEFAULT_ROUTER_URL,
      geocodingConsent: false,
      osmConsent: false,
      weatherConsent: false,
      offRouteM: 50,
      recordStepM: 5,
      navVoice: false,
      navVibrate: true,
      nav3d: true,
      tapAddsPoints: false,
      defaultActivity: '4x4',
      avoidTolls: false,
      avoidMotorways: false,
      usageStats: false,
      country: null,
      rerouteMode: 'ask',
      navDimMap: true,
      navWarnings: true,
      navDashboard: false,
      setTheme: (theme) => set({ theme }),
      setThemeAuto: (themeAuto) => set({ themeAuto }),
      setGloveMode: (gloveMode) => set({ gloveMode }),
      setSystemTextSize: (systemTextSize) => set({ systemTextSize }),
      setKeepAwake: (keepAwake) => set({ keepAwake }),
      setRoutingConsent: (routingConsent) => set({ routingConsent }),
      setRouterUrl: (routerUrl) => set({ routerUrl }),
      setGeocodingConsent: (geocodingConsent) => set({ geocodingConsent }),
      setOsmConsent: (osmConsent) => set({ osmConsent }),
      setWeatherConsent: (weatherConsent) => set({ weatherConsent }),
      setOffRouteM: (offRouteM) => set({ offRouteM }),
      setRecordStepM: (recordStepM) => set({ recordStepM }),
      setNavVoice: (navVoice) => set({ navVoice }),
      setNavVibrate: (navVibrate) => set({ navVibrate }),
      setNav3d: (nav3d) => set({ nav3d }),
      setTapAddsPoints: (tapAddsPoints) => set({ tapAddsPoints }),
      setDefaultActivity: (defaultActivity) => set({ defaultActivity }),
      setAvoidTolls: (avoidTolls) => set({ avoidTolls }),
      setAvoidMotorways: (avoidMotorways) => set({ avoidMotorways }),
      setUsageStats: (usageStats) => set({ usageStats }),
      setCountry: (country) => set({ country }),
      setRerouteMode: (rerouteMode) => set({ rerouteMode }),
      setNavDimMap: (navDimMap) => set({ navDimMap }),
      setNavWarnings: (navWarnings) => set({ navWarnings }),
      setNavDashboard: (navDashboard) => set({ navDashboard }),
    }),
    {
      name: storageKey('settings'),
      version: 4,
      // v2 : quad et SSV supprimés. v3 et v4 : nouveaux services d'adresses, l'accord est à redonner.
      migrate: (stored, version) => {
        const state = stored as Partial<SettingsState>;
        return { ...state, defaultActivity: normalizeActivity(state.defaultActivity), ...(version < 4 ? { geocodingConsent: false } : {}) } as SettingsState;
      },
      partialize: (s) => ({
        theme: s.theme,
        themeAuto: s.themeAuto,
        gloveMode: s.gloveMode,
        systemTextSize: s.systemTextSize,
        keepAwake: s.keepAwake,
        routingConsent: s.routingConsent,
        routerUrl: s.routerUrl,
        geocodingConsent: s.geocodingConsent,
        osmConsent: s.osmConsent,
        weatherConsent: s.weatherConsent,
        offRouteM: s.offRouteM,
        recordStepM: s.recordStepM,
        navVoice: s.navVoice,
        navVibrate: s.navVibrate,
        nav3d: s.nav3d,
        tapAddsPoints: s.tapAddsPoints,
        defaultActivity: s.defaultActivity,
        avoidTolls: s.avoidTolls,
        avoidMotorways: s.avoidMotorways,
        usageStats: s.usageStats,
        country: s.country,
        rerouteMode: s.rerouteMode,
        navDimMap: s.navDimMap,
        navWarnings: s.navWarnings,
        navDashboard: s.navDashboard,
      }),
    },
  ),
);
