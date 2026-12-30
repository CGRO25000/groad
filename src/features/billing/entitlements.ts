import { create } from 'zustand';
import { storageKey } from '@/features/account/namespace';
import { parseEntitlements, type Entitlements } from '@/features/cloud/profileApi';

// Fonctions qu'une offre peut ouvrir ou fermer. Les offres du service (table plans, colonne features) les citent par ces identifiants, « * » pour toutes :
// changer cette liste côté service change les droits sans publier l'application. Rien n'est restreint aujourd'hui.
export const FEATURES = ['liveShare', 'groupRide', 'sync', 'offlineZones', 'flyover', 'trips', 'safety', 'garage'] as const;
export type Feature = (typeof FEATURES)[number];

// Droits de l'offre gratuite quand le service ne répond pas (hors ligne, sans compte) : aujourd'hui, toutes les fonctions.
export const FREE_FEATURES: readonly Feature[] = FEATURES;

export type PlanState = Omit<Entitlements, 'features'> & { features: readonly string[] };

const FREE: PlanState = { plan: 'free', name: 'Gratuit', status: 'active', source: 'default', validUntil: null, cancelAtPeriodEnd: false, features: FREE_FEATURES };

const cacheKey = (): string => storageKey('entitlements');

// Dernier état connu du compte : un abonné garde ses droits hors ligne.
function readCache(): PlanState | null {
  try {
    return parseEntitlements(JSON.parse(localStorage.getItem(cacheKey()) ?? 'null'));
  } catch {
    return null;
  }
}

interface EntitlementState {
  current: PlanState;
}

export const useEntitlementStore = create<EntitlementState>()(() => ({ current: readCache() ?? FREE }));

// Droits reçus du service (null : retour à l'offre gratuite, à la déconnexion par exemple).
export function applyEntitlements(entitlements: Entitlements | null): void {
  useEntitlementStore.setState({ current: entitlements ?? FREE });
  try {
    if (entitlements) localStorage.setItem(cacheKey(), JSON.stringify(entitlements));
    else localStorage.removeItem(cacheKey());
  } catch {
    // Stockage refusé : les droits restent valables pour cette session.
  }
}

// Une offre échue ne donne plus que les droits de l'offre gratuite, même hors ligne.
export function allows(state: PlanState, feature: Feature, now: number = Date.now()): boolean {
  const live = state.validUntil === null || state.validUntil > now ? state : FREE;
  return live.features.includes('*') || live.features.includes(feature);
}

export const can = (feature: Feature): boolean => allows(useEntitlementStore.getState().current, feature);

export const useCan = (feature: Feature): boolean => useEntitlementStore((s) => allows(s.current, feature));
