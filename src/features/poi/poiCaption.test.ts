import { describe, expect, it } from 'vitest';
import { poiCaption } from './poi';

describe('texte sous un lieu de la carte', () => {
  it('met le nom, puis la catégorie en dessous', () => {
    expect(poiCaption('view', 'Belvédère du Doubs')).toEqual({ name: 'Belvédère du Doubs', sub: '\nPoint de vue' });
    expect(poiCaption('fuel', '  Station Avia ')).toEqual({ name: 'Station Avia', sub: '\nStation-service' });
  });

  it('n’écrit pas deux fois la catégorie quand le nom la dit déjà', () => {
    expect(poiCaption('water', "Point d'eau")).toEqual({ name: "Point d'eau", sub: '' });
    expect(poiCaption('parking', 'PARKING')).toEqual({ name: 'PARKING', sub: '' });
  });

  it('retombe sur la catégorie quand il n’y a pas de nom', () => {
    expect(poiCaption('camp', '')).toEqual({ name: 'Camping, bivouac', sub: '' });
    expect(poiCaption('other', '   ')).toEqual({ name: 'Autre', sub: '' });
  });
});
