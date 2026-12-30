import { publicLink } from '@/features/cloud/config';

// Version des conditions d'utilisation et de la politique de confidentialité en vigueur. À changer à chaque modification de fond : chaque compte
// est alors invité à les accepter de nouveau (voir OnlineProfile).
export const LEGAL_VERSION = '2026-12-30';

// Âge minimum pour créer un compte en ligne.
export const MIN_AGE = 16;

export type LegalPage = 'terms' | 'privacy';

// Adresse publique de la page : celle du site, ou VITE_PUBLIC_URL pour l'application Android, qui n'a pas d'adresse web à elle.
export function legalUrl(page: LegalPage): string {
  const { origin, base } = publicLink();
  return `${origin}${base}${page === 'terms' ? 'terms.html' : 'privacy.html'}`;
}
