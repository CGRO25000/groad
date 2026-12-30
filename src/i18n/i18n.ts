// Interface en plusieurs langues : le texte français est la clé. Une chaîne sans traduction s'affiche en français, jamais une clé technique.
export type Language = 'fr' | 'de' | 'it' | 'en';

export const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'fr', label: 'Français' },
  { id: 'de', label: 'Deutsch' },
  { id: 'it', label: 'Italiano' },
  { id: 'en', label: 'English' },
];

export const LANGUAGE_KEY = 'groad:language';

type Dictionary = Record<string, string>;
type Params = Record<string, string | number>;

const isLanguage = (value: unknown): value is Language => typeof value === 'string' && LANGUAGES.some((l) => l.id === value);

function readStored(): Language {
  try {
    const value = localStorage.getItem(LANGUAGE_KEY);
    return isLanguage(value) ? value : 'fr';
  } catch {
    return 'fr';
  }
}

let current: Language = readStored();
let dictionary: Dictionary = {};
const listeners = new Set<() => void>();

async function load(language: Language): Promise<Dictionary> {
  if (language === 'de') return (await import('./de')).default;
  if (language === 'it') return (await import('./it')).default;
  if (language === 'en') return (await import('./en')).default;
  return {};
}

// À attendre avant le premier affichage : charge le dictionnaire de la langue choisie.
export async function initI18n(): Promise<void> {
  dictionary = await load(current).catch(() => ({}));
  document.documentElement.lang = current;
}

export const getLanguage = (): Language => current;

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function setLanguage(language: Language): Promise<void> {
  if (language === current) return;
  const next = await load(language).catch(() => ({}));
  current = language;
  dictionary = next;
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // Stockage refusé : la langue vaut pour cette session seulement.
  }
  document.documentElement.lang = language;
  listeners.forEach((listener) => listener());
}

export function format(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

// Traduit un texte français ; {nom} est remplacé par la valeur du même nom dans params.
export function t(text: string, params?: Params): string {
  return format(dictionary[text] ?? text, params);
}

// Pour les tests : installe un dictionnaire sans passer par le chargement dynamique.
export function installDictionary(language: Language, entries: Dictionary): void {
  current = language;
  dictionary = entries;
}
