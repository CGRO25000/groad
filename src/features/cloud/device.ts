const KEY = 'groad:device';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let fallback: string | null = null;

// Identifiant aléatoire de cette installation (pas du profil) : il distingue les appareils dans les statistiques sans identifier la personne.
export function deviceId(): string {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored && UUID.test(stored)) return stored;
    const created = crypto.randomUUID();
    localStorage.setItem(KEY, created);
    return created;
  } catch {
    return (fallback ??= crypto.randomUUID());
  }
}
