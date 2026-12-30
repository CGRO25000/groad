// Service en ligne de Groad (Supabase) : adresse et clé publique fixées à la compilation. Sans eux, l'application garde son fonctionnement
// d'avant : données sur l'appareil, services /api du site, aucune statistique ni compte en ligne.

// HTTPS, ou HTTP vers une machine locale (Supabase en développement).
const URL_PATTERN = /^(https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+|http:\/\/(localhost|127\.0\.0\.1))(:\d+)?$/i;
// Clé publique « anon » (JWT) ou « publishable » : faite pour être publiée dans l'application, les droits sont dans la base.
const KEY_PATTERN = /^[\w.-]{20,}$/;

export function parseCloudUrl(raw: string | undefined): string | null {
  const url = (raw ?? '').trim().replace(/\/+$/, '');
  return URL_PATTERN.test(url) ? url : null;
}

export function parseCloudKey(raw: string | undefined): string | null {
  const key = (raw ?? '').trim();
  return KEY_PATTERN.test(key) ? key : null;
}

const url = parseCloudUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const key = parseCloudKey(import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);

export const CLOUD_URL: string | null = url && key ? url : null;
export const CLOUD_KEY: string | null = url && key ? key : null;
export const cloudConfigured: boolean = CLOUD_URL !== null;

export const cloudHost = (): string => (CLOUD_URL ? new URL(CLOUD_URL).host : '');

// Adresse publique du site qui sert la page de suivi (live.html) : l'application Android n'a pas d'adresse web, ses liens de partage pointent donc là.
const PUBLIC_URL = ((import.meta.env.VITE_PUBLIC_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');

// Origine et chemin de base des liens à partager.
export function linkBase(origin: string, base: string, publicUrl: string = PUBLIC_URL): { origin: string; base: string } {
  return /^https:\/\//i.test(publicUrl) ? { origin: publicUrl, base: '/' } : { origin, base };
}

export const publicLink = (): { origin: string; base: string } => linkBase(location.origin, import.meta.env.BASE_URL);

// Nom d'hôte des liens partagés (pour signaler une adresse locale que personne d'autre ne pourrait ouvrir).
export const publicHost = (): string => new URL(publicLink().origin).hostname;
