import { useEffect, useState } from 'react';

const COMPACT_QUERY = '(max-width: 767px), (pointer: coarse) and (max-height: 500px)';

export const isCompactLayout = () => window.matchMedia(COMPACT_QUERY).matches;

export function useCompactLayout(): boolean {
  const [compact, setCompact] = useState(isCompactLayout);

  useEffect(() => {
    const media = window.matchMedia(COMPACT_QUERY);
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  return compact;
}