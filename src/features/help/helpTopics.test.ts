import { describe, expect, it } from 'vitest';
import { HELP_TOPICS, normalizeText, searchTopics } from './helpTopics';

describe('sujets d’aide', () => {
  it('ont des identifiants et des titres uniques, et un contenu', () => {
    expect(new Set(HELP_TOPICS.map((t) => t.id)).size).toBe(HELP_TOPICS.length);
    expect(new Set(HELP_TOPICS.map((t) => t.title)).size).toBe(HELP_TOPICS.length);
    for (const topic of HELP_TOPICS) {
      expect(topic.summary.length, topic.id).toBeGreaterThan(10);
      expect(topic.steps?.length ?? 0, topic.id).toBeGreaterThan(0);
    }
  });

  it('ne répètent pas une même étape ou un même conseil dans un sujet (clés de liste)', () => {
    for (const topic of HELP_TOPICS) {
      expect(new Set(topic.steps).size, topic.id).toBe(topic.steps?.length ?? 0);
      expect(new Set(topic.tips).size, topic.id).toBe(topic.tips?.length ?? 0);
    }
  });
});

describe('recherche dans l’aide', () => {
  it('rend tout sans saisie', () => {
    expect(searchTopics(HELP_TOPICS, '')).toHaveLength(HELP_TOPICS.length);
    expect(searchTopics(HELP_TOPICS, '   ')).toHaveLength(HELP_TOPICS.length);
  });

  it('ignore accents et majuscules', () => {
    expect(normalizeText('Dépannage')).toBe('depannage');
    const ids = searchTopics(HELP_TOPICS, 'DEPANNAGE').map((t) => t.id);
    expect(ids).toContain('trouble');
  });

  it('exige tous les mots, dans n’importe quel ordre', () => {
    const ids = searchTopics(HELP_TOPICS, 'sans internet').map((t) => t.id);
    expect(ids).toContain('offline');
    expect(searchTopics(HELP_TOPICS, 'sans zzzinconnuzzz')).toHaveLength(0);
  });

  it('trouve un sujet par un mot-clé absent du texte', () => {
    expect(searchTopics(HELP_TOPICS, 'rgpd').map((t) => t.id)).toContain('privacy');
  });
});
