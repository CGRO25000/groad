import { MapPin, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { parseCoordinates, SYSTEM_LABEL } from '@/features/coords/parse';
import { formatDecimal } from '@/features/coords/projections';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { isCompactLayout } from '@/app/useCompactLayout';
import { useMapStore } from '@/features/map/mapStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import type { LngLat } from '@/lib/geo';
import { FALLBACK_GEOCODER_HOST, GEOCODER_HOST, searchPlaces, type Place } from './photon';

const MIN_QUERY = 3;
const DEBOUNCE_MS = 350;

export function GeocodingConsent() {
  const setGeocodingConsent = useSettingsStore((s) => s.setGeocodingConsent);
  return (
    <div className="space-y-3 rounded-2xl bg-surface-2 p-3 text-sm" onMouseDown={(e) => e.preventDefault()}>
      <p>
        La recherche d'adresse envoie le texte saisi et la zone affichée à <strong>{GEOCODER_HOST}</strong>. En secours, le texte est envoyé à <strong>{FALLBACK_GEOCODER_HOST}</strong> pour trouver des villes.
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

export function GeocodingAttribution() {
  return (
    <p className="mt-1 px-2 text-xs text-muted" onMouseDown={(event) => event.preventDefault()}>
      Villes de secours : <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> et <a className="underline" href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.
    </p>
  );
}

interface Props {
  placeholder: string;
  // Texte de la sélection en cours ; null si rien n'est choisi.
  value: string | null;
  onChoose: (place: { lngLat: LngLat; label: string }) => void;
  onClear?: () => void;
  // Boutons ajoutés à droite du champ.
  actions?: ReactNode;
  ariaLabel: string;
  preserveDraftOnBlur?: boolean;
}

// Champ de recherche d'adresse autonome : propose les lieux au fil de la frappe.
export function PlaceSearch({ placeholder, value, onChoose, onClear, actions, ariaLabel, preserveDraftOnBlur = false }: Props) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const online = useOnlineStatus();
  const consent = useSettingsStore((s) => s.geocodingConsent);
  const [draft, setDraft] = useState<string | null>(null);
  const [lookup, setLookup] = useState<{ query: string; places: Place[]; error: string | null } | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    setDraft(null);
  }, [value]);

  const query = (draft ?? '').trim();
  const edited = draft !== null && draft !== (value ?? '');
  // Des coordonnées saisies (WGS84, LV95, Lambert-93, plus code) donnent un résultat direct, sans interroger le service d'adresses.
  const coordPlace = useMemo<Place | null>(() => {
    if (!edited || query.length < 3) return null;
    const center = useMapStore.getState().map?.getCenter();
    const hit = parseCoordinates(query, center ? [center.lng, center.lat] : undefined);
    return hit ? { id: 'coords', label: formatDecimal(hit.lngLat), detail: SYSTEM_LABEL[hit.system], lngLat: hit.lngLat } : null;
  }, [edited, query]);
  const searchable = edited && query.length >= MIN_QUERY && consent && online && !coordPlace;
  const current = lookup && lookup.query === query ? lookup : null;
  const places = [...(coordPlace ? [coordPlace] : []), ...(searchable ? (current?.places ?? []) : [])];

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const center = useMapStore.getState().map?.getCenter();
      const near: LngLat | null = center ? [center.lng, center.lat] : null;
      try {
        const found = await searchPlaces(query, near, controller.signal);
        setLookup({ query, places: found, error: null });
        setActive(0);
      } catch (error) {
        if (!controller.signal.aborted) setLookup({ query, places: [], error: error instanceof Error ? error.message : 'Recherche impossible.' });
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchable, query]);

  const choose = (place: Place) => {
    onChoose({ lngLat: place.lngLat, label: place.detail ? `${place.label}, ${place.detail}` : place.label });
    setDraft(null);
    if (isCompactLayout()) inputRef.current?.blur();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') setDraft(null);
    else if (e.key === 'ArrowDown' && places.length > 0) {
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

  const status = !edited || query.length < MIN_QUERY || !consent
    ? null
    : !online
      ? 'Hors connexion.'
      : !current
        ? places.length === 0
          ? 'Recherche…'
          : null
        : (current.error ?? (places.length === 0 ? 'Aucun résultat.' : null));

  return (
    <div>
      <div className="flex items-center gap-1.5 rounded-2xl bg-surface-2 pl-4 focus-within:ring-2 focus-within:ring-accent">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={places.length > 0}
          aria-controls={listId}
          aria-activedescendant={places.length > 0 ? `${listId}-${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          placeholder={placeholder}
          value={draft ?? value ?? ''}
          onFocus={(e) => {
            if (draft === null) {
              setDraft(value ?? '');
              e.currentTarget.select();
            }
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (!preserveDraftOnBlur) setDraft(null);
          }}
          onKeyDown={onKeyDown}
          className="min-h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
        {value && onClear && (
          <button
            type="button"
            aria-label="Effacer"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClear}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
        {actions}
      </div>

      {edited && !consent && query.length >= 1 && !coordPlace && (
        <div className="mt-2">
          <GeocodingConsent />
        </div>
      )}
      {places.length > 0 && (
        <ul id={listId} role="listbox" aria-label="Résultats" className="mt-1 overflow-hidden rounded-2xl bg-surface-2">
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
    </div>
  );
}
