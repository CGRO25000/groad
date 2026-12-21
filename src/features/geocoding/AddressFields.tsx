import { LocateFixed, MapPin, X } from 'lucide-react';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { fitPoints } from '@/features/map/camera';
import { useMapStore } from '@/features/map/mapStore';
import { useEditorStore, type Endpoint } from '@/features/routes/editorStore';
import { pointKey } from '@/features/routing/path';
import { useSettingsStore } from '@/features/settings/settingsStore';
import type { LngLat } from '@/lib/geo';
import { FALLBACK_GEOCODER_HOST, GEOCODER_HOST, searchPlaces, type Place } from './photon';
import { GeocodingAttribution } from './PlaceSearch';

const MIN_QUERY = 3;
const DEBOUNCE_MS = 350;

const META: Record<Endpoint, { label: string; letter: string; placeholder: string; dot: string }> = {
  start: { label: 'Départ', letter: 'A', placeholder: 'Adresse de départ', dot: 'bg-[#16a34a]' },
  end: { label: 'Arrivée', letter: 'B', placeholder: "Adresse d'arrivée", dot: 'bg-[#dc2626]' },
};

interface Lookup {
  query: string;
  places: Place[];
  error: string | null;
}

// Après un choix, cadre la carte sur ce qui est défini (un seul point, ou départ et arrivée).
function reveal() {
  const { points, pendingEnd } = useEditorStore.getState();
  const all = pendingEnd ? [...points, pendingEnd] : points;
  fitPoints(all, 'left');
}

function ConsentCard() {
  const setGeocodingConsent = useSettingsStore((s) => s.setGeocodingConsent);
  return (
    <div className="space-y-3 rounded-2xl bg-surface-2 p-3 text-sm" onMouseDown={(e) => e.preventDefault()}>
      <p>
        La recherche d'adresse envoie le texte saisi et la zone affichée sur la carte au service{' '}
        <strong>{GEOCODER_HOST}</strong> (Komoot, données OpenStreetMap). En secours, le texte est envoyé à <strong>{FALLBACK_GEOCODER_HOST}</strong> pour trouver des villes. « Ma
        position » et les points posés sur la carte fonctionnent sans cet accord.
      </p>
      <button
        type="button"
        onClick={() => setGeocodingConsent(true)}
        className="min-h-11 w-full rounded-2xl bg-accent px-3 font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Autoriser la recherche d'adresse
      </button>
    </div>
  );
}

function AddressField({ which }: { which: Endpoint }) {
  const meta = META[which];
  const listId = useId();
  const online = useOnlineStatus();
  const consent = useSettingsStore((s) => s.geocodingConsent);
  const labels = useEditorStore((s) => s.labels);
  const committed = useEditorStore((s) =>
    which === 'start' ? (s.points[0] ?? null) : (s.pendingEnd ?? (s.points.length >= 2 ? s.points[s.points.length - 1] : null)),
  );
  const fix = useGpsStore((s) => s.fix);
  const gpsStatus = useGpsStore((s) => s.status);

  // null = champ non modifié : on affiche l'adresse retenue.
  const [draft, setDraft] = useState<string | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [active, setActive] = useState(0);
  const [waitingFix, setWaitingFix] = useState(false);

  const committedLabel = committed ? (labels[pointKey(committed)] ?? 'Point sur la carte') : '';
  const query = (draft ?? '').trim();
  const open = draft !== null;
  // Le texte affiché au focus est l'adresse retenue : on ne cherche qu'une fois qu'il a été modifié.
  const edited = open && draft !== committedLabel;
  const searchable = edited && query.length >= MIN_QUERY && consent && online;
  const current = lookup && lookup.query === query ? lookup : null;
  const loading = searchable && !current;
  const places = searchable ? (current?.places ?? []) : [];

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const map = useMapStore.getState().map;
      const center = map ? map.getCenter() : null;
      const near: LngLat | null = center ? [center.lng, center.lat] : null;
      try {
        const found = await searchPlaces(query, near, controller.signal);
        setLookup({ query, places: found, error: null });
        setActive(0);
      } catch (error) {
        if (!controller.signal.aborted) {
          setLookup({ query, places: [], error: error instanceof Error ? error.message : 'Recherche impossible.' });
        }
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchable, query]);

  const choose = (place: Place) => {
    useEditorStore.getState().setEndpoint(which, place.lngLat, place.detail ? `${place.label}, ${place.detail}` : place.label);
    setDraft(null);
    reveal();
  };

  const applyPosition = (position: LngLat) => {
    useEditorStore.getState().setEndpoint('start', position, 'Ma position');
    setDraft(null);
    reveal();
  };

  // La position demandée avant le premier signal GPS est appliquée dès son arrivée.
  useEffect(() => {
    if (!waitingFix) return;
    if (fix) {
      setWaitingFix(false);
      useEditorStore.getState().setEndpoint('start', [fix.lng, fix.lat], 'Ma position');
      reveal();
    } else if (gpsStatus === 'denied' || gpsStatus === 'unavailable') {
      setWaitingFix(false);
    }
  }, [waitingFix, fix, gpsStatus]);

  const onMyPosition = () => {
    if (fix) {
      applyPosition([fix.lng, fix.lat]);
      return;
    }
    setWaitingFix(true);
    startGps();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setDraft(null);
    } else if (e.key === 'ArrowDown' && places.length > 0) {
      e.preventDefault();
      setActive((i) => (i + 1) % places.length);
    } else if (e.key === 'ArrowUp' && places.length > 0) {
      e.preventDefault();
      setActive((i) => (i - 1 + places.length) % places.length);
    } else if (e.key === 'Enter' && places[active]) {
      e.preventDefault();
      choose(places[active]);
    }
  };

  const status = (() => {
    if (!edited || query.length < MIN_QUERY || !consent) return null;
    if (!online) return "Hors connexion : la recherche d'adresse demande Internet. Touchez la carte pour poser le point.";
    if (loading) return places.length === 0 ? 'Recherche…' : null;
    if (current?.error) return current.error;
    if (places.length === 0) return 'Aucun résultat.';
    return null;
  })();

  return (
    <div>
      <div className="flex items-center gap-1.5 rounded-2xl bg-surface-2 pl-3 focus-within:ring-2 focus-within:ring-accent">
        <span
          aria-hidden="true"
          className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white ${meta.dot}`}
        >
          {meta.letter}
        </span>
        <input
          type="text"
          role="combobox"
          aria-label={meta.label}
          aria-expanded={places.length > 0}
          aria-controls={listId}
          aria-activedescendant={places.length > 0 ? `${listId}-${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          placeholder={meta.placeholder}
          value={draft ?? committedLabel}
          onFocus={(e) => {
            setDraft(committedLabel);
            e.currentTarget.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => setDraft(null)}
          onKeyDown={onKeyDown}
          className="min-h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
        {committed && (
          <button
            type="button"
            aria-label={`Retirer le point de ${meta.label.toLowerCase()}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => useEditorStore.getState().clearEndpoint(which)}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
        {which === 'start' && (
          <button
            type="button"
            aria-label="Partir de ma position"
            title="Partir de ma position"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onMyPosition}
            className={`mr-1 grid size-11 shrink-0 place-items-center rounded-full bg-surface ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent ${
              waitingFix ? 'animate-pulse' : ''
            }`}
          >
            <LocateFixed className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {edited && !consent && query.length >= 1 && (
        <div className="mt-2">
          <ConsentCard />
        </div>
      )}

      {places.length > 0 && (
        <ul id={listId} role="listbox" aria-label={`Résultats pour ${meta.label.toLowerCase()}`} className="mt-1 overflow-hidden rounded-2xl bg-surface-2">
          {places.map((place, i) => (
            <li
              key={place.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(place)}
              className={`flex min-h-11 cursor-pointer items-start gap-2 px-3 py-2 text-sm ${i === active ? 'bg-accent/15' : ''}`}
            >
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{place.label}</span>
                {place.detail && <span className="block truncate text-xs text-muted">{place.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {status && (
        <p className="mt-1 px-2 text-xs text-muted" role="status">
          {status}
        </p>
      )}
      {consent && <GeocodingAttribution />}
      {which === 'start' && waitingFix && (
        <p className="mt-1 px-2 text-xs text-muted" role="status">
          Recherche de votre position GPS…
        </p>
      )}
    </div>
  );
}

// Départ et arrivée saisis comme dans une application de cartes : adresse, ou « Ma position » pour le départ.
export function AddressFields() {
  return (
    <div className="space-y-2">
      <AddressField which="start" />
      <AddressField which="end" />
    </div>
  );
}
