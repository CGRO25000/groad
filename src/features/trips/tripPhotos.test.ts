import { describe, expect, it } from 'vitest';
import type { Photo } from '@/features/photos/types';
import type { Route } from '@/features/routes/types';
import { photoFiles, photoOwners, photosZip, type TripPhoto } from './tripPhotos';
import type { Trip } from './types';

const trip = (stageIds: string[], stageInfo?: Trip['stageInfo']): Trip => ({ id: 't', name: 'Tour du Jura', stageIds, maxHoursPerDay: 6, createdAt: 0, updatedAt: 0, stageInfo });
const route = (id: string, name: string) => ({ id, name }) as Route;
const photo = (id: string, ownerId: string, takenAt: number, content = 'x'): Photo => ({
  id,
  ownerKind: 'route',
  ownerId,
  blob: new Blob([content], { type: 'image/jpeg' }),
  thumb: new Blob(['t'], { type: 'image/jpeg' }),
  lngLat: null,
  takenAt,
});

describe('photoOwners', () => {
  it('liste les parcours des étapes et leurs traces, avec le jour', () => {
    const owners = photoOwners(trip(['a', 'b'], { b: { trackIds: ['k1'] } }), [route('a', 'Nord'), route('b', 'Col du Jura')]);
    expect(owners).toEqual([
      { id: 'a', day: 1, name: 'Nord' },
      { id: 'b', day: 2, name: 'Col du Jura' },
      { id: 'k1', day: 2, name: 'Col du Jura' },
    ]);
  });

  it('ignore les parcours supprimés', () => {
    expect(photoOwners(trip(['a', 'gone']), [route('a', 'Nord')])).toEqual([{ id: 'a', day: 1, name: 'Nord' }]);
  });
});

describe('photoFiles', () => {
  const photos: TripPhoto[] = [
    { photo: photo('p1', 'a', 1), day: 1, name: 'Nord' },
    { photo: photo('p2', 'a', 2), day: 1, name: 'Nord' },
    { photo: photo('p3', 'b', 3), day: 2, name: 'Col du Jura' },
  ];

  it('numérote les photos de chaque jour', () => {
    expect(photoFiles(photos).map((f) => f.name)).toEqual(['jour-1-nord-01.jpg', 'jour-1-nord-02.jpg', 'jour-2-col-du-jura-01.jpg']);
  });

  it('range les photos dans une archive nommée d’après le voyage', async () => {
    const zip = await photosZip(photos, 'Tour du Jura');
    expect(zip.name).toBe('tour-du-jura-photos.zip');
    expect(zip.mime).toBe('application/zip');
    expect(zip.content.size).toBeGreaterThan(3 * 31);
  });
});
