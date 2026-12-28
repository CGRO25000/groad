import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { parseCoordinates, SYSTEM_LABEL } from '@/features/coords/parse';
import { formatDecimal } from '@/features/coords/projections';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { isCompactLayout } from '@/app/useCompactLayout';
import { useMapStore } from '@/features/map/mapStore';
import { useSettingsStore } from '@/features/settings/settingsStore';
import type { LngLat } from '@/lib/geo';
import { EXACT_GEOCODER_HOST, FALLBACK_GEOCODER_HOST, GEOCODER_HOST, type Place } from './photon';
import { PlaceResults } from './PlaceResults';
import { usePlaceLookup } from './usePlaceLookup';

const MIN_QUERY = 3;
export const NO_RESULT = "Aucun résultat, même approchant. Vérifiez l'orthographe ou essayez le nom de la commune.";

export function GeocodingConsent({ extra }: { extra?: string }) {
  const setGeocodingConsent = useSettingsStore((s) => s.setGeocodingConsent);
  return (
    <div className="space-y-3 rounded-2xl bg-surface-2 p-3 text-sm" onMouseDown={(e) => e.preventDefault()}>
      <p>
        La recherche d'adresse envoie le texte saisi et la zone affichée à <strong>{GEOCODER_HOST}</strong> (Komoot, données OpenStreetMap). Si ce service ne répond pas, ou si vous demandez l'adresse exacte, le texte est envoyé à{' '}
        <strong>{EXACT_GEOCODER_HOST}</strong> (OpenStreetMap), puis en dernier secours à <strong>{FALLBACK_GEOCODER_HOST}</strong> pour trouver des villes. {extra}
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
      Adresses : © contributeurs <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>. Villes de secours : <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> et <a className="underline" href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.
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
  const lookup = usePlaceLookup(query, searchable);
  const places = useMemo(() => [...(coordPlace ? [coordPlace] : []), ...lookup.places], [coordPlace, lookup.places]);

  useEffect(() => {
    setActive(0);
  }, [lookup.places]);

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
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (places[active]) choose(places[active]);
      else if (searchable && !lookup.exact && !lookup.loading) lookup.searchExact();
    }
  };

  const status = !edited || query.length < MIN_QUERY || !consent
    ? null
    : !online
      ? 'Hors connexion.'
      : lookup.loading
        ? places.length === 0
          ? lookup.exact ? "Recherche de l'adresse exacte…" : 'Recherche…'
          : null
        : (lookup.error ?? (places.length === 0 ? NO_RESULT : null));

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
      <PlaceResults
        listId={listId}
        label="Résultats"
        places={places}
        active={active}
        onChoose={choose}
        askExact={lookup.canAskExact ? { query, run: lookup.searchExact } : null}
        hint={lookup.approximate ? `Pas de nom identique à « ${query} » : noms proches.` : null}
      />
      {status && (
        <p className="mt-1 px-2 text-xs text-muted" role="status">
          {status}
        </p>
      )}
      {consent && places.length > 0 && <GeocodingAttribution />}
    </div>
  );
}
