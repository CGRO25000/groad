import { describe, expect, it } from 'vitest';
import { LEGAL_VERSION, MIN_AGE } from './legal';

const pages = import.meta.glob('../../../public/{terms,privacy}.html', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const page = (name: string): string => pages[`../../../public/${name}.html`];

describe('pages légales', () => {
  it.each(['terms', 'privacy'])('%s : porte la version en vigueur dans les deux langues et indique l\'âge minimum', (name) => {
    const html = page(name);
    expect(html.match(new RegExp(`Version ${LEGAL_VERSION}\\.`, 'g'))).toHaveLength(2);
    expect(html).toContain('lang="fr"');
    expect(html).toContain('lang="en"');
    expect(html).toContain(`${MIN_AGE} ans`);
    expect(html).toContain(`${MIN_AGE}`);
  });

  it('la politique de confidentialité couvre chaque donnée envoyée au service en ligne', () => {
    const html = page('privacy');
    for (const topic of ['Suivi en direct', 'Compte en ligne', 'Profil détaillé', 'Statistiques d\'usage', 'Synchronisation chiffrée', 'Suggestions', 'Exporter mes données', 'Supprimer mon compte en ligne']) {
      expect(html, topic).toContain(topic);
    }
  });

  it('les conditions renvoient à la politique et réservent les secours', () => {
    const html = page('terms');
    expect(html).toContain('href="privacy.html"');
    expect(html).toMatch(/ne remplacent pas les services de secours/);
  });
});
