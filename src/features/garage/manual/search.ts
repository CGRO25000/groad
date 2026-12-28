import { normalizeText } from '@/features/geocoding/textMatch';
import { fuzzyScore, wordScore } from '../fuzzy';
import { PART_LABEL, type Manual, type ManualTask } from './types';

// Recherche dans le manuel simplifié : tolère fautes de frappe, accents, questions en langage courant (« quand changer la chaine ? »).

const STOP = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'au', 'aux', 'et', 'ou', 'en', 'dans', 'sur', 'pour', 'par', 'avec', 'sans', 'mon', 'ma', 'mes', 'ton', 'ta', 'ce', 'cet', 'cette', 'ces',
  'je', 'tu', 'il', 'on', 'que', 'qui', 'quand', 'comment', 'quoi', 'est', 'sont', 'faire', 'fait', 'changer', 'remplacer', 'regler', 'verifier', 'controler', 'entretien', 'entretenir', 'dois', 'doit', 'faut', 'quel', 'quelle',
]);

export function queryWords(query: string): string[] {
  return normalizeText(query)
    .split(' ')
    .filter((word) => word !== '' && !STOP.has(word) && (word.length >= 2 || /\d/.test(word)));
}

const tokens = (text: string): string[] => normalizeText(text).split(' ').filter(Boolean);

export interface TaskHit {
  task: ManualTask;
  score: number;
}

// Tâches du manuel les plus proches de la saisie : le nom et les mots-clés pèsent le plus, puis l'organe, puis le texte des instructions.
export function searchTasks(manual: Manual, query: string, limit = 8): TaskHit[] {
  const words = queryWords(query);
  if (words.length === 0) return [];
  return manual.tasks
    .map((task) => {
      const strong = tokens(`${task.name} ${task.keywords.join(' ')}`);
      const medium = tokens(PART_LABEL[task.part]);
      const weak = tokens([task.summary, ...task.steps, ...(task.warnings ?? []), ...(task.supplies ?? []), task.intervalNote ?? ''].join(' '));
      let total = 0;
      for (const word of words) {
        let best = 0;
        for (const token of strong) best = Math.max(best, wordScore(word, token));
        for (const token of medium) best = Math.max(best, wordScore(word, token) * 0.9);
        for (const token of weak) best = Math.max(best, wordScore(word, token) * 0.65);
        total += best;
      }
      return { task, score: Math.max(total / words.length, fuzzyScore(query, task.name)) };
    })
    .filter((hit) => hit.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
