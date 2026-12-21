// Espace de stockage du profil connecté : chaque profil a ses propres clés localStorage et sa propre base IndexedDB.
// Module sans dépendance : il est lu au chargement des stores, qui ne doivent être importés qu'après la connexion.

export const ACCOUNTS_KEY = 'groad:accounts';
export const SESSION_KEY = 'groad:session';
export const PURGE_KEY = 'groad:purge';

// Espace des données créées avant l'arrivée des profils (clés « offroad:… », base « offroad ») : le premier profil qui les reprend
// les garde sous ce nom, ce qui évite toute migration.
export const LEGACY_NS = 'offroad';
const NO_SESSION_NS = 'groad-nosession';

export const NS_PATTERN = /^[a-z0-9-]{3,64}$/i;

type Reader = Pick<Storage, 'getItem'>;

// Espace du profil de la session, ou null sans session valide.
export function readSessionNs(storage: Reader): string | null {
  try {
    const session = JSON.parse(storage.getItem(SESSION_KEY) ?? 'null') as { id?: unknown } | null;
    const accounts = JSON.parse(storage.getItem(ACCOUNTS_KEY) ?? '[]') as unknown;
    if (!session || typeof session.id !== 'string' || !Array.isArray(accounts)) return null;
    const profile = accounts.find((a): a is { id: string; ns: unknown } => !!a && typeof a === 'object' && (a as { id?: unknown }).id === session.id);
    return profile && typeof profile.ns === 'string' && NS_PATTERN.test(profile.ns) ? profile.ns : null;
  } catch {
    return null;
  }
}

let cached: string | null = null;

export function storageNs(): string {
  if (cached) return cached;
  // Tests Node (pas de navigateur) : espace historique.
  if (typeof document === 'undefined') return LEGACY_NS;
  const ns = readSessionNs(localStorage);
  if (!ns) {
    console.error('Groad : espace de stockage demandé sans profil connecté.');
    return NO_SESSION_NS;
  }
  cached = ns;
  return ns;
}

export const storageKey = (name: string): string => `${storageNs()}:${name}`;
