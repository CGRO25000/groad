import { useCallback, useEffect, useState } from 'react';
import { useMapStore } from '@/features/map/mapStore';
import type { LngLat } from '@/lib/geo';
import { looksLikeAddress, searchPlaces, type Place } from './photon';

const DEBOUNCE_MS = 350;
const NONE: Place[] = [];

interface Lookup {
  query: string;
  exact: boolean;
  places: Place[];
  error: string | null;
}

export interface PlaceLookup {
  places: Place[];
  // Recherche en cours pour ce texte (les résultats précédents restent affichés).
  loading: boolean;
  error: string | null;
  // La recherche d'adresse exacte a été demandée pour ce texte.
  exact: boolean;
  // Propose « Chercher l'adresse exacte » : la saisie ressemble à une adresse et aucun résultat n'en porte le numéro.
  canAskExact: boolean;
  // Aucun nom ne correspond exactement à la saisie : les lieux listés en sont les plus proches (faute de frappe).
  approximate: boolean;
  searchExact: () => void;
}

// Propose lieux et adresses au fil de la frappe ; l'adresse exacte (numéro de rue) se demande d'un geste, sans requête à chaque touche.
export function usePlaceLookup(query: string, searchable: boolean): PlaceLookup {
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [exactFor, setExactFor] = useState<string | null>(null);
  const exact = exactFor === query;

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const center = useMapStore.getState().map?.getCenter();
      const near: LngLat | null = center ? [center.lng, center.lat] : null;
      try {
        const places = await searchPlaces(query, near, controller.signal, { exact });
        setLookup({ query, exact, places, error: null });
      } catch (error) {
        if (!controller.signal.aborted) setLookup({ query, exact, places: [], error: error instanceof Error ? error.message : 'Recherche impossible.' });
      }
    }, exact ? 0 : DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchable, query, exact]);

  const current = lookup && lookup.query === query && lookup.exact === exact ? lookup : null;
  const shown = current ?? (lookup && lookup.query === query ? lookup : null);
  const places = searchable ? (shown?.places ?? NONE) : NONE;
  const hasNumber = places.some((place) => place.source === 'nominatim' || (place.kind === 'address' && /\d/.test(place.label)));
  const searchExact = useCallback(() => setExactFor(query), [query]);

  return {
    places,
    loading: searchable && !current,
    error: searchable ? (current?.error ?? null) : null,
    exact,
    canAskExact: searchable && !exact && !!current && looksLikeAddress(query) && !hasNumber,
    approximate: searchable && places.length > 0 && places[0].approx === true,
    searchExact,
  };
}
