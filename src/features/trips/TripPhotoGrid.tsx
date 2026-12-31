import { useState } from 'react';
import { Thumb, Viewer } from '@/features/photos/PhotosSection';
import type { TripPhoto } from './tripPhotos';

// Photos du voyage, jour par jour ; toucher une photo l'ouvre en grand.
export function TripPhotoGrid({ photos }: { photos: readonly TripPhoto[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const days = [...new Set(photos.map((p) => p.day))];
  const current = photos.find((p) => p.photo.id === open)?.photo ?? null;

  return (
    <div className="space-y-3">
      {days.map((day) => {
        const list = photos.filter((p) => p.day === day);
        return (
          <section key={day} aria-label={`Photos du jour ${day}`} className="space-y-1.5">
            <p className="text-xs font-medium text-muted">
              Jour {day} · {list[0].name}
            </p>
            <ul className="grid grid-cols-4 gap-2">
              {list.map(({ photo }) => (
                <li key={photo.id}>
                  <Thumb photo={photo} onOpen={() => setOpen(photo.id)} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {current && <Viewer photo={current} onClose={() => setOpen(null)} />}
    </div>
  );
}
