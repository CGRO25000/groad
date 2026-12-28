import { editDistance, normalizeText } from '@/features/geocoding/textMatch';

// Recherche tolérante pour le catalogue et le manuel : accents, majuscules, fautes de frappe, début de mot, « fe350 » pour « FE 350 ».

const words = (text: string): string[] => normalizeText(text).split(' ').filter(Boolean);

// Ressemblance d'un mot saisi avec un mot du texte : identique, début de mot, ou une à deux fautes (jamais sur un nombre : 350 n'est pas 450).
export function wordScore(query: string, candidate: string): number {
  if (query === candidate) return 1;
  if (candidate.startsWith(query)) return 0.8 + 0.15 * (query.length / candidate.length);
  if (/\d/.test(query) || /\d/.test(candidate)) return 0;
  const budget = query.length <= 3 ? 0 : query.length <= 5 ? 1 : 2;
  if (budget === 0) return 0;
  let best = 0;
  const full = editDistance(query, candidate);
  if (full <= budget) best = 0.85 - 0.12 * full;
  if (candidate.length > query.length) {
    const head = editDistance(query, candidate.slice(0, query.length));
    if (head <= budget) best = Math.max(best, 0.75 - 0.12 * head);
  }
  return best;
}

// Note de 0 à 1 d'un texte pour une saisie : moyenne, mot par mot, du meilleur rapprochement ; les mots saisis collés ou séparés ne comptent pas (« fe350 » = « FE 350 »).
export function fuzzyScore(query: string, text: string): number {
  const q = words(query);
  if (q.length === 0) return 1;
  const c = words(text);
  if (c.length === 0) return 0;
  const joinedQuery = q.join('');
  const joinedText = c.join('');
  let compound = 0;
  if (joinedText === joinedQuery) compound = 1;
  else if (joinedText.startsWith(joinedQuery)) compound = 0.9;
  else if (joinedQuery.length >= 3 && joinedText.includes(joinedQuery)) compound = 0.7;
  let total = 0;
  for (const word of q) {
    let best = 0;
    for (const token of c) best = Math.max(best, wordScore(word, token));
    total += best;
  }
  return Math.max(total / q.length, compound);
}

// Garde les entrées assez proches de la saisie, les meilleures d'abord (à égalité : ordre d'origine).
export function fuzzyFilter<T>(items: readonly T[], query: string, textOf: (item: T) => string, limit: number, minScore = 0.55): T[] {
  if (normalizeText(query) === '') return items.slice(0, limit);
  return items
    .map((item, index) => ({ item, index, score: fuzzyScore(query, textOf(item)) }))
    .filter((entry) => entry.score >= minScore)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.item);
}
