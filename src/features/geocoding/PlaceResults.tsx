import { Building2, House, MapPin, Search } from 'lucide-react';
import type { Place } from './photon';

const ICON = { address: House, city: Building2, place: MapPin } as const;

interface Props {
  listId: string;
  label: string;
  places: Place[];
  active: number;
  onChoose: (place: Place) => void;
  // Texte saisi, pour proposer la recherche d'adresse exacte ; null si elle n'est pas proposée.
  askExact: { query: string; run: () => void } | null;
  // Remarque affichée au-dessus de la liste (par exemple : les noms proposés ne sont que proches de la saisie).
  hint?: string | null;
}

// Résultats d'une recherche de lieu : une ligne par lieu (pictogramme selon adresse, commune ou lieu), puis la demande d'adresse exacte.
export function PlaceResults({ listId, label, places, active, onChoose, askExact, hint = null }: Props) {
  return (
    <>
      {places.length > 0 && hint && (
        <p className="mt-1 px-2 text-xs text-muted">{hint}</p>
      )}
      {places.length > 0 && (
        <ul id={listId} role="listbox" aria-label={label} className="mt-1 overflow-hidden rounded-2xl bg-surface-2">
          {places.map((place, i) => {
            const Icon = ICON[place.kind ?? 'place'];
            return (
              <li
                key={place.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onChoose(place)}
                className={`flex min-h-12 cursor-pointer items-start gap-2.5 px-3 py-2.5 text-sm active:bg-accent/25 ${i === active ? 'bg-accent/15' : ''}`}
              >
                <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{place.label}</span>
                  {place.detail && <span className="block truncate text-xs text-muted">{place.detail}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {askExact && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={askExact.run}
          className="mt-1 flex min-h-12 w-full items-center gap-2.5 rounded-2xl bg-surface-2 px-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Search className="size-4 shrink-0 text-accent" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Chercher l'adresse exacte « {askExact.query} »</span>
        </button>
      )}
    </>
  );
}
