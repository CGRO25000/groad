import type { LngLat } from '@/lib/geo';

// Photo jointe à un parcours créé ou à une trace enregistrée ; reste sur l'appareil (IndexedDB), jamais envoyée.
export interface Photo {
  id: string;
  ownerKind: 'route' | 'track' | 'mark';
  ownerId: string;
  // Image réduite (grand côté 1280 px) et vignette (grand côté 240 px), en JPEG.
  blob: Blob;
  thumb: Blob;
  // Lieu de la prise de vue (GPS de l'appareil) ; null si le GPS n'avait pas de position récente.
  lngLat: LngLat | null;
  caption?: string;
  takenAt: number;
}
