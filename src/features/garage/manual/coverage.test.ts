import { describe, expect, it } from 'vitest';
import type { Activity } from '@/features/routes/types';
import { makesFor } from '../catalog';
import { hasOfficialLink, officialManualLink, officialSiteFor } from './official';

const ACTIVITIES: Activity[] = ['moto', 'quad', '4x4', 'vtt'];

// Marques du catalogue sans lien connu : elles passent par la recherche web. Toute autre marque ajoutée au catalogue doit recevoir un lien.
const WITHOUT_LINK: Record<Activity, string[]> = {
  moto: ['Husaberg', 'Zontes'],
  quad: ['Aeon', 'Goes', 'Linhai'],
  '4x4': ['Steyr-Puch', 'Willys'],
  vtt: ['Sunn'],
  rando: [],
};

describe('liens vers les manuels officiels : couverture du catalogue', () => {
  it.each(ACTIVITIES)('chaque marque (%s) a un lien officiel, sauf celles de la liste connue', (activity) => {
    const missing = makesFor(activity).filter((make) => !hasOfficialLink(activity, make));
    expect(missing.sort()).toEqual([...WITHOUT_LINK[activity]].sort());
  });

  it('n\'a pas de lien pour une marque sans lien connu : la recherche web prend le relais', () => {
    for (const [activity, makes] of Object.entries(WITHOUT_LINK) as [Activity, string[]][]) {
      for (const make of makes) expect(officialManualLink({ activity, make, model: 'x' })?.kind).toBe('web');
    }
  });

  it('ne garde que des domaines bien formés (pas d\'adresse complète, pas de chemin)', () => {
    for (const activity of ACTIVITIES) {
      for (const make of makesFor(activity)) {
        const domain = officialSiteFor(activity, make);
        if (domain !== null) expect(domain, `${activity} / ${make}`).toMatch(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/);
      }
    }
  });

  it('ne construit que des liens https vers un portail ou vers une recherche, jamais vers un fichier', () => {
    for (const activity of ACTIVITIES) {
      for (const make of makesFor(activity)) {
        const link = officialManualLink({ activity, make, model: 'Modèle 1', year: 2022 });
        expect(link, `${activity} / ${make}`).not.toBeNull();
        const url = new URL(link!.url);
        expect(url.protocol).toBe('https:');
        expect(url.pathname.toLowerCase().endsWith('.pdf')).toBe(false);
        if (link!.kind !== 'portal') expect(url.origin).toBe('https://duckduckgo.com');
      }
    }
  });
});
