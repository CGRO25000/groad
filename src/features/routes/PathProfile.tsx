import type { LngLat } from '@/lib/geo';
import { formatElevation } from '@/lib/format';
import { ElevationProfile } from './ElevationProfile';
import type { KnownProfile } from './profileSeries';
import { usePathElevation } from './usePathElevation';

interface Props {
  // Doit rester le même tableau tant que le tracé ne change pas.
  coords: LngLat[];
  // Profil déjà relevé sur ce tracé : évite de relire les altitudes.
  known?: KnownProfile | null;
  // Distance déjà parcourue (m), en navigation.
  positionM?: number | null;
}

// Aperçu du profil d'altitude d'un tracé qui n'a pas de profil enregistré (itinéraire rapide, navigation).
export function PathProfile({ coords, known = null, positionM = null }: Props) {
  const elevation = usePathElevation(coords, known);
  if (coords.length < 2) return null;

  if (elevation.status !== 'ready') {
    return (
      <p role="status" className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">
        {elevation.status === 'unavailable' ? 'Altitudes indisponibles (connexion requise).' : 'Calcul des altitudes…'}
      </p>
    );
  }

  const { series, ascentM, descentM } = elevation;
  return (
    <div role="group" aria-label="Profil d'altitude du parcours" className="space-y-1">
      <ElevationProfile dist={series.dist} ele={series.ele} coords={series.coords} position={positionM} />
      <p className="text-center text-xs text-muted tabular-nums">
        Dénivelé + {formatElevation(ascentM)} · − {formatElevation(descentM)}
      </p>
    </div>
  );
}
