import { useEffect, useMemo, useRef, useState } from 'react';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useNavStore } from '@/features/navigation/navStore';
import { useMarksStore } from '@/features/marks/marksStore';
import { buildRoutePath, snapToPath } from '@/features/navigation/path';
import { useDisplayTheme } from '@/features/settings/displayTheme';
import { scrollBehavior } from '@/lib/motion';
import { buildRoadbook, roadbookHtml } from './roadbook';

// Après un geste de lecture (défilement à la main), le défilement automatique attend avant de reprendre.
const PAUSE_MS = 8000;

// Road book affiché à côté de la carte pendant la navigation : la ligne où l'on se trouve est surlignée et défile toute seule au fil des kilomètres.
export function NavRoadbook() {
  const route = useNavStore((s) => s.route);
  const marks = useMarksStore((s) => s.marks);
  const fix = useGpsStore((s) => s.fix);
  const theme = useDisplayTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const last = useRef<number | null>(null);
  const pausedUntil = useRef(0);

  const html = useMemo(() => (route ? roadbookHtml(buildRoadbook(route, marks), theme !== 'light') : ''), [route, theme, marks]);
  // La progression se mesure sur le parcours d'origine, même après un recalcul qui a changé le tracé suivi.
  const original = useMemo(() => (route ? buildRoutePath(route) : null), [route]);

  const distanceM = useMemo(() => {
    if (!original || !fix) return null;
    const progress = snapToPath(original, [fix.lng, fix.lat], last.current);
    return progress.offRouteM < 300 ? progress.distanceM : null;
  }, [original, fix]);
  useEffect(() => {
    last.current = distanceM;
  }, [distanceM]);

  // Un geste dans le document du road book suspend le défilement automatique.
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!loaded || !doc) return;
    const pause = () => {
      pausedUntil.current = Date.now() + PAUSE_MS;
    };
    const events = ['wheel', 'touchstart', 'pointerdown'] as const;
    events.forEach((name) => doc.addEventListener(name, pause, { passive: true }));
    return () => events.forEach((name) => doc.removeEventListener(name, pause));
  }, [loaded]);

  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!loaded || !doc) return;
    const rows = [...doc.querySelectorAll<HTMLElement>('tr[data-d]')];
    if (rows.length === 0) return;
    let now = -1;
    if (distanceM !== null) rows.forEach((row, i) => (Number(row.dataset.d) <= distanceM ? (now = i) : undefined));
    rows.forEach((row, i) => {
      row.classList.toggle('done', now >= 0 && i < now);
      row.classList.toggle('now', i === now);
    });
    if (Date.now() < pausedUntil.current) return;
    const target = rows[Math.max(0, now)];
    const view = doc.scrollingElement;
    if (view) view.scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + view.scrollTop - view.clientHeight * 0.3), behavior: scrollBehavior() });
  }, [loaded, distanceM]);

  if (!route) return null;

  return (
    <iframe
      ref={frame}
      title={`Road book — ${route.name}`}
      srcDoc={html}
      sandbox="allow-same-origin"
      onLoad={() => setLoaded(true)}
      className="min-h-0 w-full flex-1 rounded-2xl border-0 bg-white"
    />
  );
}
