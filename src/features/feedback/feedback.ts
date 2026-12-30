import { cloudConfigured, cloudHost } from '@/features/cloud/config';

export const FEEDBACK_KINDS = [
  { id: 'idea', label: 'Idée' },
  { id: 'problem', label: 'Problème' },
  { id: 'other', label: 'Autre' },
] as const;

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]['id'];

export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 2000;
export const CONTACT_MAX = 120;
// Au-delà, certaines messageries refusent d'ouvrir le lien « mailto: ».
const MAIL_BODY_MAX = 1500;

export interface Suggestion {
  id: string;
  kind: FeedbackKind;
  message: string;
  // E-mail ou téléphone pour répondre ; vide si l'utilisateur n'en donne pas.
  contact: string;
  // Informations techniques jointes à l'envoi.
  withTech: boolean;
  createdAt: number;
  // Confié au service ou à la messagerie ; null tant que ce n'est pas fait.
  sentAt: number | null;
}

export interface TechInfo {
  app: string;
  browser: string;
  screen: string;
  language: string;
  online: boolean;
  installed: boolean;
}

export const kindLabel = (kind: FeedbackKind): string => FEEDBACK_KINDS.find((k) => k.id === kind)?.label ?? 'Autre';

// Texte nettoyé : espaces de bord retirés, lignes vides en série réduites, longueur bornée.
export function cleanMessage(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MESSAGE_MAX);
}

export const cleanContact = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, CONTACT_MAX);

export function validateMessage(text: string): string | null {
  return cleanMessage(text).length < MESSAGE_MIN ? `Décrivez votre suggestion en quelques mots (au moins ${MESSAGE_MIN} caractères).` : null;
}

export function isEmail(text: string): boolean {
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(text.trim());
}

// Ce qui peut accompagner un message : l'appareil et l'application, jamais une position ni des données de parcours.
export function techInfo(): TechInfo {
  const standalone = typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;
  return {
    app: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'inconnue',
    browser: navigator.userAgent,
    screen: `${screen.width}×${screen.height} @${window.devicePixelRatio || 1}`,
    language: navigator.language,
    online: navigator.onLine,
    installed: standalone,
  };
}

const techLines = (tech: TechInfo): string[] => [
  `Version : ${tech.app}`,
  `Navigateur : ${tech.browser}`,
  `Écran : ${tech.screen}`,
  `Langue : ${tech.language}`,
  `Connexion : ${tech.online ? 'en ligne' : 'hors ligne'}`,
  `Application installée : ${tech.installed ? 'oui' : 'non'}`,
];

export function subjectOf(s: Pick<Suggestion, 'kind' | 'message'>): string {
  const first = cleanMessage(s.message).split('\n')[0];
  return `[Groad · ${kindLabel(s.kind)}] ${first.length > 60 ? `${first.slice(0, 57)}…` : first}`;
}

// Texte à copier, partager ou envoyer par e-mail.
export function formatSuggestion(s: Suggestion, tech: TechInfo | null): string {
  const lines = [`Type : ${kindLabel(s.kind)}`, '', cleanMessage(s.message)];
  if (s.contact) lines.push('', `Contact : ${s.contact}`);
  if (s.withTech && tech) lines.push('', '—', ...techLines(tech));
  return lines.join('\n');
}

export function mailtoUrl(email: string, s: Suggestion, tech: TechInfo | null): string {
  let body = formatSuggestion(s, tech);
  if (body.length > MAIL_BODY_MAX) body = `${body.slice(0, MAIL_BODY_MAX - 1)}…`;
  return `mailto:${email}?subject=${encodeURIComponent(subjectOf(s))}&body=${encodeURIComponent(body)}`;
}

// Corps envoyé au service de réception (POST JSON).
export function payloadOf(s: Suggestion, tech: TechInfo | null): Record<string, unknown> {
  return {
    kind: s.kind,
    message: cleanMessage(s.message),
    contact: s.contact || null,
    createdAt: s.createdAt,
    app: s.withTech ? tech : null,
  };
}

// Service de réception (POST) ou adresse e-mail, fixés à la compilation ; sans eux, les suggestions restent sur l'appareil.
export const FEEDBACK_URL: string = ((import.meta.env.VITE_FEEDBACK_URL as string | undefined) ?? '').trim();
export const FEEDBACK_EMAIL: string = ((import.meta.env.VITE_FEEDBACK_EMAIL as string | undefined) ?? '').trim();

export type FeedbackChannel = 'post' | 'mail' | 'local';

export function channelFor(url: string, email: string, cloud = false): FeedbackChannel {
  // Le service en ligne (base de données) prime sur tout autre canal.
  if (cloud) return 'post';
  // Les suggestions ne partent que chiffrées (HTTPS), sauf vers un serveur local de développement.
  if (/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)([:/]|$))/i.test(url)) return 'post';
  if (isEmail(email)) return 'mail';
  return 'local';
}

export const CHANNEL: FeedbackChannel = channelFor(FEEDBACK_URL, FEEDBACK_EMAIL, cloudConfigured);

// Nom de l'hôte du service, pour l'indiquer à l'utilisateur avant l'envoi.
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export const feedbackHost = (): string => (cloudConfigured ? cloudHost() : hostOf(FEEDBACK_URL));
