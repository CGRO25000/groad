import type { GeoJSONSource } from 'maplibre-gl';
import { Check, Copy, ExternalLink, Navigation } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { directionsUrl, osmUrl, type SharedPosition } from '@/features/share/positionLink';
import { ageText } from '../liveCore';
import { cameraPadding, useMap } from './LiveViewer';

const clockOf = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const BUTTON = 'flex min-h-11 items-center gap-2 rounded-2xl px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
// Au-delà, la personne a probablement bougé : la page le dit plutôt que de laisser croire à une position actuelle.
const OLD_MS = 15 * 60_000;

// Position envoyée une seule fois par un proche : une carte avec le point, l'heure de la mesure et de quoi s'y rendre.
export default function PositionViewer({ position }: { position: SharedPosition }) {
  const container = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const map = useMap(container, () => {});
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const coordinates = `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!map) return;
    (map.getSource('pos') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [position.lng, position.lat] } }] });
    map.jumpTo({ center: [position.lng, position.lat], zoom: 16, padding: cameraPadding(card.current) });
  }, [map, position]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(coordinates);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Copie refusée : les coordonnées restent affichées à l'écran.
    }
  };

  const ageMs = position.at === null ? null : Math.max(0, now - position.at);
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-surface text-fg">
      <div className="absolute inset-0">
        <div ref={container} role="application" aria-label="Carte de la position partagée" className="size-full" />
      </div>
      <section ref={card} aria-label="Position partagée" className="pointer-events-auto fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-10 max-h-[calc(100dvh-var(--safe-top)-1.5rem)] space-y-2 overflow-y-auto rounded-3xl bg-surface/95 p-4 text-fg shadow-xl ring-1 ring-line backdrop-blur md:inset-x-auto md:left-4 md:w-96">
        <h1 className="text-lg leading-6 font-semibold break-words">{position.name ? `Position de ${position.name}` : 'Position partagée'}</h1>
        <p className="text-sm text-muted">
          {position.at === null || ageMs === null ? 'Heure de la mesure inconnue.' : `Relevée à ${clockOf(position.at)} (${ageText(ageMs)}).`}
          {position.accuracyM !== null && ` Précision ±${position.accuracyM} m.`}
        </p>
        <p role="note" className={`rounded-xl bg-surface-2 px-3 py-2 text-xs ${ageMs !== null && ageMs > OLD_MS ? 'text-danger' : ''}`}>
          {ageMs !== null && ageMs > OLD_MS ? 'Cette position est ancienne : la personne a sans doute bougé depuis. ' : ''}
          C’est la position à un instant précis, pas un suivi en direct.
        </p>
        <p className="rounded-2xl bg-surface-2 px-3 py-2 text-sm font-semibold tabular-nums">{coordinates}</p>
        <div className="flex flex-wrap gap-2">
          <a href={directionsUrl(position.lat, position.lng)} target="_blank" rel="noopener noreferrer" className={`${BUTTON} bg-accent font-semibold text-accent-fg`}>
            <Navigation className="size-4" aria-hidden="true" />
            Itinéraire
          </a>
          <button type="button" onClick={() => void copy()} className={`${BUTTON} bg-surface-2`}>
            {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
            {copied ? 'Copié' : 'Copier les coordonnées'}
          </button>
          <a href={osmUrl(position.lat, position.lng)} target="_blank" rel="noopener noreferrer" className={`${BUTTON} bg-surface-2`}>
            <ExternalLink className="size-4" aria-hidden="true" />
            Ouvrir dans OpenStreetMap
          </a>
        </div>
      </section>
    </div>
  );
}
