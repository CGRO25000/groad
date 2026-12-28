import { LocateFixed, X } from 'lucide-react';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { isCompactLayout } from '@/app/useCompactLayout';
import { dismissKeyboard } from '@/app/useKeyboard';
import { startGps } from '@/features/gps/gpsService';
import { useGpsStore } from '@/features/gps/gpsStore';
import { fitPoints } from '@/features/map/camera';
import { useEditorStore, type Endpoint } from '@/features/routes/editorStore';
import { pointKey } from '@/features/routing/path';
import { useSettingsStore } from '@/features/settings/settingsStore';
import type { Place } from './photon';
import { GeocodingAttribution, GeocodingConsent, NO_RESULT } from './PlaceSearch';
import { PlaceResults } from './PlaceResults';
import { usePlaceLookup } from './usePlaceLookup';

const MIN_QUERY = 3;

const META: Record<Endpoint, { label: string; letter: string; placeholder: string; dot: string }> = {
  start: { label: 'Départ', letter: 'A', placeholder: 'Adresse de départ', dot: 'bg-[#16a34a]' },
  end: { label: 'Arrivée', letter: 'B', placeholder: "Adresse d'arrivée", dot: 'bg-[#dc2626]' },
};

// Après un choix, cadre la carte sur ce qui est défini (un seul point, ou départ et arrivée).
function reveal() {
  const { points, pendingEnd } = useEditorStore.getState();
  const all = pendingEnd ? [...points, pendingEnd] : points;
  fitPoints(all, 'left');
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
  const [active, setActive] = useState(0);
  const [waitingFix, setWaitingFix] = useState(false);

  const committedLabel = committed ? (labels[pointKey(committed)] ?? 'Point sur la carte') : '';
  const query = (draft ?? '').trim();
  const open = draft !== null;
  // Le texte affiché au focus est l'adresse retenue : on ne cherche qu'une fois qu'il a été modifié.
  const edited = open && draft !== committedLabel;
  const searchable = edited && query.length >= MIN_QUERY && consent && online;
  const lookup = usePlaceLookup(query, searchable);
  const places = lookup.places;
  const askExact = lookup.canAskExact ? { query, run: lookup.searchExact } : null;

  useEffect(() => {
    setActive(0);
  }, [places]);

  const choose = (place: Place) => {
    useEditorStore.getState().setEndpoint(which, place.lngLat, place.detail ? `${place.label}, ${place.detail}` : place.label);
    setDraft(null);
    if (isCompactLayout()) dismissKeyboard();
    reveal();
  };

  const applyPosition = (position: [number, number]) => {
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
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (places[active]) choose(places[active]);
      else if (searchable && !lookup.exact && !lookup.loading) lookup.searchExact();
    }
  };

  const status = (() => {
    if (!edited || query.length < MIN_QUERY || !consent) return null;
    if (!online) return "Hors connexion : la recherche d'adresse demande Internet. Touchez la carte pour poser le point.";
    if (lookup.loading) return places.length === 0 ? (lookup.exact ? "Recherche de l'adresse exacte…" : 'Recherche…') : null;
    if (lookup.error) return lookup.error;
    if (places.length === 0) return NO_RESULT;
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
          <GeocodingConsent extra="« Ma position » et les points posés sur la carte fonctionnent sans cet accord." />
        </div>
      )}

      <PlaceResults
        listId={listId}
        label={`Résultats pour ${meta.label.toLowerCase()}`}
        places={places}
        active={active}
        onChoose={choose}
        askExact={askExact}
        hint={lookup.approximate ? `Pas de nom identique à « ${query} » : noms proches.` : null}
      />
      {status && (
        <p className="mt-1 px-2 text-xs text-muted" role="status">
          {status}
        </p>
      )}
      {consent && places.length > 0 && <GeocodingAttribution />}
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
