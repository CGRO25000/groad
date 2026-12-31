import { countryOf } from '@/features/country/countries';
import { normalizeActivity } from '@/features/routes/activities';
import type { Activity } from '@/features/routes/types';
import { THEMES, type Theme } from '@/features/settings/theme';
import { ACCOUNTS_KEY, LEGACY_NS, NS_PATTERN, PURGE_KEY, SESSION_KEY } from './namespace';

export type Provider = 'local' | 'google';

export const REROUTE_CHOICES = ['off', 'ask', 'auto'] as const;
export type RerouteChoice = (typeof REROUTE_CHOICES)[number];

// Verrou par mot de passe : seule l'empreinte est conservée.
export interface PasswordLock {
  algo: 'pbkdf2-sha256';
  iterations: number;
  salt: string;
  hash: string;
}

// Réponses de l'assistant d'accueil, appliquées aux réglages au premier démarrage du profil.
export interface ProfileSetup {
  // Pays d'origine (code ISO), choisi à l'accueil.
  country?: string;
  activity: Activity;
  make?: string;
  model?: string;
  vehicleName?: string;
  tankL?: number;
  consumption?: number;
  routingConsent: boolean;
  geocodingConsent: boolean;
  geocodingConsentVersion?: 2;
  osmConsent: boolean;
  weatherConsent: boolean;
  // Réglages d'affichage, d'itinéraire et de navigation choisis à l'accueil ; absents, ils gardent leur valeur par défaut.
  theme?: Theme;
  themeAuto?: boolean;
  gloveMode?: boolean;
  avoidTolls?: boolean;
  avoidMotorways?: boolean;
  navVoice?: boolean;
  navVibrate?: boolean;
  keepAwake?: boolean;
  nav3d?: boolean;
  navWarnings?: boolean;
  navDashboard?: boolean;
  rerouteMode?: RerouteChoice;
  usageStats?: boolean;
}

export interface Profile {
  id: string;
  ns: string;
  name: string;
  email?: string;
  picture?: string;
  provider: Provider;
  googleSub?: string;
  createdAt: number;
  lastLoginAt: number;
  lock?: PasswordLock;
  setup?: ProfileSetup;
}

export class AccountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountError';
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type ScanStore = Store & Pick<Storage, 'key' | 'length'>;

export const MAX_NAME_CHARS = 40;
export const MIN_PASSWORD_CHARS = 8;

export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_CHARS);
}

export function isValidEmail(value: string): boolean {
  return value.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

export function initials(name: string): string {
  const words = cleanName(name).split(' ').filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

const newId = (): string => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined);
const num = (v: unknown, min: number, max: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined);

function readLock(raw: unknown): PasswordLock | undefined {
  if (!isObject(raw) || raw.algo !== 'pbkdf2-sha256') return undefined;
  const iterations = num(raw.iterations, 1000, 5_000_000);
  const salt = text(raw.salt, 100);
  const hash = text(raw.hash, 200);
  return iterations && salt && hash ? { algo: 'pbkdf2-sha256', iterations, salt, hash } : undefined;
}

const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);

function readSetup(raw: unknown): ProfileSetup | undefined {
  if (!isObject(raw)) return undefined;
  return {
    country: typeof raw.country === 'string' && countryOf(raw.country) ? raw.country : undefined,
    activity: normalizeActivity(raw.activity),
    make: text(raw.make, MAX_NAME_CHARS),
    model: text(raw.model, 60),
    vehicleName: text(raw.vehicleName, MAX_NAME_CHARS),
    tankL: num(raw.tankL, 1, 2000),
    consumption: num(raw.consumption, 0.1, 100),
    routingConsent: raw.routingConsent === true,
    geocodingConsent: raw.geocodingConsent === true,
    geocodingConsentVersion: raw.geocodingConsentVersion === 2 ? 2 : undefined,
    osmConsent: raw.osmConsent === true,
    weatherConsent: raw.weatherConsent === true,
    theme: THEMES.find((t) => t === raw.theme),
    themeAuto: bool(raw.themeAuto),
    gloveMode: bool(raw.gloveMode),
    avoidTolls: bool(raw.avoidTolls),
    avoidMotorways: bool(raw.avoidMotorways),
    navVoice: bool(raw.navVoice),
    navVibrate: bool(raw.navVibrate),
    keepAwake: bool(raw.keepAwake),
    nav3d: bool(raw.nav3d),
    navWarnings: bool(raw.navWarnings),
    navDashboard: bool(raw.navDashboard),
    rerouteMode: REROUTE_CHOICES.find((m) => m === raw.rerouteMode),
    usageStats: bool(raw.usageStats),
  };
}

function readProfile(raw: unknown): Profile | null {
  if (!isObject(raw)) return null;
  const id = text(raw.id, 80);
  const ns = text(raw.ns, 64);
  const name = typeof raw.name === 'string' ? cleanName(raw.name) : '';
  if (!id || !ns || !NS_PATTERN.test(ns) || !name) return null;
  const picture = text(raw.picture, 600);
  return {
    id,
    ns,
    name,
    email: text(raw.email, 120),
    picture: picture?.startsWith('https://') ? picture : undefined,
    provider: raw.provider === 'google' ? 'google' : 'local',
    googleSub: text(raw.googleSub, 80),
    createdAt: num(raw.createdAt, 0, 1e15) ?? 0,
    lastLoginAt: num(raw.lastLoginAt, 0, 1e15) ?? 0,
    lock: readLock(raw.lock),
    setup: readSetup(raw.setup),
  };
}

export function loadProfiles(storage: Pick<Storage, 'getItem'>): Profile[] {
  try {
    const raw = JSON.parse(storage.getItem(ACCOUNTS_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.map(readProfile).filter((p): p is Profile => p !== null) : [];
  } catch {
    return [];
  }
}

function save(storage: Store, profiles: Profile[]): void {
  try {
    storage.setItem(ACCOUNTS_KEY, JSON.stringify(profiles));
  } catch {
    throw new AccountError("Impossible d'enregistrer le profil : le stockage du navigateur est indisponible ou plein.");
  }
}

export interface NewProfile {
  name: string;
  provider: Provider;
  email?: string;
  picture?: string;
  googleSub?: string;
  lock?: PasswordLock;
  setup?: ProfileSetup;
  // Reprend les données d'avant les profils (voir LEGACY_NS).
  adoptLegacy?: boolean;
}

export function createProfile(storage: Store, input: NewProfile, now = Date.now(), id = newId()): Profile {
  const profiles = loadProfiles(storage);
  const name = cleanName(input.name);
  if (!name) throw new AccountError('Indiquez un nom.');
  if (input.googleSub && profiles.some((p) => p.googleSub === input.googleSub)) throw new AccountError('Ce compte Google a déjà un profil sur cet appareil.');
  const legacyTaken = profiles.some((p) => p.ns === LEGACY_NS);
  const profile: Profile = {
    id,
    ns: input.adoptLegacy && !legacyTaken ? LEGACY_NS : `groad-${id.replace(/[^a-z0-9]/gi, '').slice(0, 24).toLowerCase()}`,
    name,
    email: input.email,
    picture: input.picture,
    provider: input.provider,
    googleSub: input.googleSub,
    createdAt: now,
    lastLoginAt: now,
    lock: input.lock,
    setup: input.setup,
  };
  save(storage, [...profiles, profile]);
  return profile;
}

export interface ProfilePatch {
  name?: string;
  email?: string | null;
  picture?: string | null;
  lastLoginAt?: number;
  lock?: PasswordLock | null;
  setup?: ProfileSetup | null;
}

export function updateProfile(storage: Store, id: string, patch: ProfilePatch): Profile | null {
  const profiles = loadProfiles(storage);
  const current = profiles.find((p) => p.id === id);
  if (!current) return null;
  const next: Profile = { ...current };
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (!name) throw new AccountError('Indiquez un nom.');
    next.name = name;
  }
  if (patch.email !== undefined) next.email = patch.email ?? undefined;
  if (patch.picture !== undefined) next.picture = patch.picture ?? undefined;
  if (patch.lastLoginAt !== undefined) next.lastLoginAt = patch.lastLoginAt;
  if (patch.lock !== undefined) next.lock = patch.lock ?? undefined;
  if (patch.setup !== undefined) next.setup = patch.setup ?? undefined;
  save(storage, profiles.map((p) => (p.id === id ? next : p)));
  return next;
}

export function findGoogleProfile(storage: Pick<Storage, 'getItem'>, sub: string): Profile | null {
  return loadProfiles(storage).find((p) => p.googleSub === sub) ?? null;
}

export function readSessionId(storage: Pick<Storage, 'getItem'>): string | null {
  try {
    const session = JSON.parse(storage.getItem(SESSION_KEY) ?? 'null') as { id?: unknown } | null;
    return session && typeof session.id === 'string' ? session.id : null;
  } catch {
    return null;
  }
}

export function activeProfile(storage: Pick<Storage, 'getItem'>): Profile | null {
  const id = readSessionId(storage);
  return id ? (loadProfiles(storage).find((p) => p.id === id) ?? null) : null;
}

export function startSession(storage: Store, id: string, now = Date.now()): Profile {
  const profile = updateProfile(storage, id, { lastLoginAt: now });
  if (!profile) throw new AccountError('Profil introuvable.');
  try {
    storage.setItem(SESSION_KEY, JSON.stringify({ id, at: now }));
  } catch {
    throw new AccountError('Impossible d\u2019ouvrir la session : le stockage du navigateur est indisponible.');
  }
  return profile;
}

export function endSession(storage: Store): void {
  storage.removeItem(SESSION_KEY);
}

// Retire le profil ; ses données sont effacées au prochain démarrage (voir purge.ts), quand aucun store ne les tient ouvertes.
export function removeProfile(storage: Store, id: string): Profile | null {
  const profiles = loadProfiles(storage);
  const target = profiles.find((p) => p.id === id);
  if (!target) return null;
  save(storage, profiles.filter((p) => p.id !== id));
  if (readSessionId(storage) === id) endSession(storage);
  const queue = new Set(pendingPurge(storage));
  queue.add(target.ns);
  storage.setItem(PURGE_KEY, JSON.stringify([...queue]));
  return target;
}

export function pendingPurge(storage: Pick<Storage, 'getItem'>): string[] {
  try {
    const raw = JSON.parse(storage.getItem(PURGE_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string' && NS_PATTERN.test(v)) : [];
  } catch {
    return [];
  }
}

export function markPurged(storage: Store, done: string[]): void {
  const left = pendingPurge(storage).filter((ns) => !done.includes(ns));
  if (left.length > 0) storage.setItem(PURGE_KEY, JSON.stringify(left));
  else storage.removeItem(PURGE_KEY);
}

// Données d'avant les profils présentes sur l'appareil et pas encore reprises par un profil.
export function hasLegacyData(storage: ScanStore): boolean {
  if (loadProfiles(storage).some((p) => p.ns === LEGACY_NS)) return false;
  for (let i = 0; i < storage.length; i++) if (storage.key(i)?.startsWith(`${LEGACY_NS}:`)) return true;
  return false;
}

// Efface les clés localStorage d'un espace.
export function removeNamespaceKeys(storage: ScanStore, ns: string): void {
  const prefix = `${ns}:`;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  keys.forEach((key) => storage.removeItem(key));
}
