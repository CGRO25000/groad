import { MIN_AGE } from '@/features/legal/legal';
import { ACTIVITY_ORDER, type Activity } from '@/features/routes/types';
import { CloudError } from './rpc';

// Profil en ligne : formes échangées avec les fonctions de la base (supabase/migrations/20261230180000_groad_accounts.sql) et leurs contrôles côté application.

export const GENDERS = ['female', 'male', 'non_binary', 'other', 'undisclosed'] as const;
export type Gender = (typeof GENDERS)[number];

export const FREQUENCIES = ['rarely', 'monthly', 'weekly', 'daily'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const PURPOSES = ['leisure', 'sport', 'touring', 'work', 'training', 'safety'] as const;
export type Purpose = (typeof PURPOSES)[number];

export type ConsentKind = 'terms' | 'privacy' | 'age' | 'analytics' | 'demographics' | 'marketing';

export interface ProfileDetails {
  birthYear: number | null;
  gender: Gender | null;
  country: string | null;
  activities: Activity[];
  ridingFrequency: Frequency | null;
  purposes: Purpose[];
}

export interface Accepted {
  version: string | null;
  at: number | null;
}

export interface Consents {
  terms: Accepted | null;
  privacy: Accepted | null;
  age: Accepted | null;
  analytics: boolean;
  demographics: boolean;
  marketing: boolean;
}

export interface Entitlements {
  plan: string;
  name: string;
  status: string;
  source: 'subscription' | 'grant' | 'default';
  validUntil: number | null;
  cancelAtPeriodEnd: boolean;
  features: string[];
}

export interface OnlineProfile {
  email: string | null;
  displayName: string | null;
  createdAt: number | null;
  details: ProfileDetails;
  consents: Consents;
  entitlements: Entitlements | null;
}

export const emptyDetails = (): ProfileDetails => ({ birthYear: null, gender: null, country: null, activities: [], ridingFrequency: null, purposes: [] });

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pick = <T extends string>(list: readonly T[], v: unknown): T | null => list.find((x) => x === v) ?? null;
const pickAll = <T extends string>(list: readonly T[], v: unknown): T[] => (Array.isArray(v) ? list.filter((x) => v.includes(x)) : []);

export function parseEntitlements(json: unknown): Entitlements | null {
  if (!isRecord(json) || typeof json.plan !== 'string') return null;
  return {
    plan: json.plan,
    name: text(json.name) ?? json.plan,
    status: text(json.status) ?? 'active',
    source: pick(['subscription', 'grant', 'default'] as const, json.source) ?? 'default',
    validUntil: num(json.validUntil),
    cancelAtPeriodEnd: json.cancelAtPeriodEnd === true,
    features: Array.isArray(json.features) ? json.features.filter((f): f is string => typeof f === 'string') : [],
  };
}

function parseAccepted(v: unknown): Accepted | null {
  return isRecord(v) ? { version: text(v.version), at: num(v.at) } : null;
}

// Réponse de get_my_profile ; null quand ce n'est pas un profil (base pas à jour, réponse inattendue).
export function parseOnlineProfile(json: unknown): OnlineProfile | null {
  if (!isRecord(json) || !isRecord(json.details) || !isRecord(json.consents)) return null;
  const d = json.details;
  const c = json.consents;
  return {
    email: text(json.email),
    displayName: text(json.displayName),
    createdAt: num(json.createdAt),
    details: {
      birthYear: num(d.birthYear),
      gender: pick(GENDERS, d.gender),
      country: typeof d.country === 'string' && /^[A-Z]{2}$/.test(d.country) ? d.country : null,
      activities: pickAll(ACTIVITY_ORDER, d.activities),
      ridingFrequency: pick(FREQUENCIES, d.ridingFrequency),
      purposes: pickAll(PURPOSES, d.purposes),
    },
    consents: {
      terms: parseAccepted(c.terms),
      privacy: parseAccepted(c.privacy),
      age: parseAccepted(c.age),
      analytics: c.analytics === true,
      demographics: c.demographics === true,
      marketing: c.marketing === true,
    },
    entitlements: parseEntitlements(json.entitlements),
  };
}

// Les conditions, la confidentialité et la confirmation d'âge doivent être acceptées dans la version en vigueur.
export function legalAccepted(profile: OnlineProfile, version: string): boolean {
  const { terms, privacy, age } = profile.consents;
  return terms?.version === version && privacy?.version === version && age !== null;
}

export type BirthYearCheck = { ok: true; year: number | null } | { ok: false; error: 'invalid' | 'too_young' };

// Année de naissance saisie : vide = non renseignée ; 16 ans révolus au minimum (l'année seule, jamais la date).
export function checkBirthYear(input: string, now: Date = new Date()): BirthYearCheck {
  const value = input.trim();
  if (value === '') return { ok: true, year: null };
  if (!/^\d{4}$/.test(value)) return { ok: false, error: 'invalid' };
  const year = Number(value);
  if (year < 1900) return { ok: false, error: 'invalid' };
  if (year > now.getFullYear() - MIN_AGE) return { ok: false, error: 'too_young' };
  return { ok: true, year };
}

// Corps de update_my_profile : tout le formulaire, les champs vides effaçant la valeur gardée.
export function detailsPatch(d: ProfileDetails): Record<string, unknown> {
  return {
    birth_year: d.birthYear,
    gender: d.gender,
    country: d.country,
    activities: d.activities.length > 0 ? d.activities : null,
    riding_frequency: d.ridingFrequency,
    purposes: d.purposes.length > 0 ? d.purposes : null,
  };
}

// Fonction absente : la base n'a pas reçu la dernière migration.
export const isMissingFunction = (error: unknown): boolean => error instanceof CloudError && error.status === 404 && /^PGRST/.test(error.code);

export function profileMessage(error: unknown): string {
  if (error instanceof CloudError) {
    switch (error.code) {
      case 'too_young':
        return `Il faut avoir ${MIN_AGE} ans ou plus.`;
      case 'consent_required':
        return "Activez d'abord le profil détaillé : sans votre accord, ces informations ne sont pas gardées.";
      case 'active_subscription':
        return "Un abonnement est en cours : résiliez-le d'abord, puis supprimez le compte.";
      case 'rate_limited':
        return 'Trop de demandes : réessayez dans un moment.';
      case 'invalid':
        return 'Une valeur est refusée : vérifiez les champs.';
      case 'network':
        return 'Service en ligne injoignable : vérifiez votre connexion.';
      default:
        break;
    }
  }
  return 'Opération impossible : réessayez dans un instant.';
}
