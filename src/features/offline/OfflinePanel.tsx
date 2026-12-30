import { CloudDownload, Crosshair, MapPin, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { Panel, PanelSection } from '@/components/Panel';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useMapStore } from '@/features/map/mapStore';
import { t } from '@/i18n/i18n';
import { useLanguage } from '@/i18n/useLanguage';
import { formatBytes, formatDate } from '@/lib/format';
import type { LngLat } from '@/lib/geo';
import { planZone, ZONE_RADII_M } from './plan';
import { useOfflineStore } from './offlineStore';

const PLACEHOLDER = 'https://tiles.openfreemap.org/planet/version/{z}/{x}/{y}.pbf';
const BUTTON = 'flex min-h-11 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';
const FIELD = 'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';

const mapCenter = (): LngLat | null => {
  const c = useMapStore.getState().map?.getCenter();
  return c ? [c.lng, c.lat] : null;
};

const defaultName = (center: LngLat, radiusM: number) => t('Zone {lat}, {lng} · {km} km', { lat: center[1].toFixed(2), lng: center[0].toFixed(2), km: radiusM / 1000 });

// Cartes hors ligne par zone : fond de carte et relief dans un rayon autour d'un point, sans parcours. Les itinéraires s'y calculent sur l'appareil.
export default function OfflinePanel() {
  useLanguage();
  const online = useOnlineStatus();
  const areas = useOfflineStore((s) => s.areas);
  const loaded = useOfflineStore((s) => s.loaded);
  const job = useOfflineStore((s) => s.job);
  const error = useOfflineStore((s) => s.error);
  const fix = useGpsStore((s) => s.fix);
  const map = useMapStore((s) => s.map);
  const [center, setCenter] = useState<LngLat | null>(mapCenter);
  const [radiusM, setRadiusM] = useState<number>(10_000);
  const [relief, setRelief] = useState(true);
  const [name, setName] = useState('');

  useEffect(() => {
    if (!loaded) void useOfflineStore.getState().load();
  }, [loaded]);

  // La carte peut finir de se charger après l'ouverture du panneau.
  useEffect(() => {
    if (map) setCenter((current) => current ?? mapCenter());
  }, [map]);

  const plan = useMemo(() => (center ? planZone(center, radiusM, PLACEHOLDER, relief) : null), [center, radiusM, relief]);
  const zones = Object.values(areas).filter((a) => a.id.startsWith('zone:'));
  const progress = job?.progress;
  const percent = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  const store = useOfflineStore.getState;

  const start = () => {
    if (!center) return;
    void store().download({ kind: 'zone', id: `z${Date.now().toString(36)}`, name: name.trim() || defaultName(center, radiusM), line: [center], relief, radiusM });
    setName('');
  };

  return (
    <Panel title={t('Cartes hors ligne')} peek>
      <PanelSection title={t('Télécharger une zone')}>
        <p className="mb-3 text-sm text-muted">
          {t("Fond de carte et relief autour d'un point, pour naviguer sans Internet. Dans une zone téléchargée, les itinéraires et les recalculs se font sur l'appareil (calcul approximatif).")}
        </p>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setCenter(mapCenter())} className={`${BUTTON} bg-surface-2 font-medium`}>
              <MapPin className="size-4" aria-hidden="true" />
              {t('Centre de la carte')}
            </button>
            <button type="button" disabled={!fix} onClick={() => fix && setCenter([fix.lng, fix.lat])} className={`${BUTTON} bg-surface-2 font-medium`}>
              <Crosshair className="size-4" aria-hidden="true" />
              {t('Ma position')}
            </button>
          </div>
          <p className="text-xs text-muted" role="status">
            {center ? t('Centre : {lat}, {lng}', { lat: center[1].toFixed(4), lng: center[0].toFixed(4) }) : t('Carte non prête.')}
          </p>
          <div role="radiogroup" aria-label={t('Rayon')} className="grid grid-cols-4 gap-2">
            {ZONE_RADII_M.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={radiusM === r}
                onClick={() => setRadiusM(r)}
                className={`min-h-11 rounded-2xl px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${radiusM === r ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
              >
                {r / 1000} km
              </button>
            ))}
          </div>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{t('Nom (facultatif)')}</span>
            <input type="text" value={name} maxLength={60} placeholder={center ? defaultName(center, radiusM) : ''} onChange={(e) => setName(e.target.value)} className={FIELD} />
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={relief} onChange={(e) => setRelief(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
            <span>{t('Inclure le relief (ombrage, courbes de niveau, 3D)')}</span>
          </label>
          {plan && !job && (
            <p className="text-sm text-muted">
              {t('≈ {tiles} tuiles, ≈ {size}.', { tiles: plan.vector + plan.relief, size: formatBytes(plan.estimateBytes) })}
              {plan.tooLarge && <span className="text-danger"> {t('Zone trop étendue : choisissez un rayon plus petit.')}</span>}
            </p>
          )}
          {job ? (
            <div className="space-y-2">
              <div role="progressbar" aria-label={t('Téléchargement de la carte')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${percent}%` }} />
              </div>
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 text-sm text-muted tabular-nums">
                  {job.phase === 'planning' ? t('Préparation…') : `${percent} % · ${progress?.done ?? 0}/${progress?.total ?? 0} · ${formatBytes(progress?.bytes ?? 0)}`}
                </p>
                <button type="button" onClick={() => store().cancel()} className={`${BUTTON} bg-surface-2`}>
                  <X className="size-4" aria-hidden="true" />
                  {t('Annuler')}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={start} disabled={!online || !plan || plan.tooLarge} className={`${BUTTON} w-full bg-accent text-accent-fg`}>
              <CloudDownload className="size-4" aria-hidden="true" />
              {t('Télécharger la zone')}
            </button>
          )}
          {!online && <p className="text-xs text-danger">{t('Hors ligne : le téléchargement demande Internet.')}</p>}
          {error && !job && (
            <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      </PanelSection>

      <PanelSection title={t('Mes zones')}>
        {zones.length === 0 ? (
          <p className="text-sm text-muted">{t('Aucune zone téléchargée.')}</p>
        ) : (
          <ul className="space-y-2">
            {zones.map((zone) => (
              <li key={zone.id} className="flex items-center gap-2 rounded-2xl bg-surface-2 p-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate font-medium">{zone.name}</p>
                  <p className="text-xs text-muted">
                    {t('{tiles} tuiles · ≈ {size} · {date}', { tiles: zone.tiles, size: formatBytes(zone.bytes), date: formatDate(zone.at) })}
                    {zone.missing > 0 && <span className="text-danger"> · {t('incomplète ({n} manquantes)', { n: zone.missing })}</span>}
                  </p>
                </div>
                {zone.center && (
                  <button
                    type="button"
                    onClick={() => useMapStore.getState().map?.flyTo({ center: zone.center!, zoom: 10 })}
                    className="min-h-11 shrink-0 rounded-xl bg-surface px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {t('Voir')}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={t('Supprimer {name}', { name: zone.name })}
                  onClick={() => {
                    if (window.confirm(t('Supprimer la carte de cette zone ?'))) void store().remove(zone.ownerId);
                  }}
                  className="grid size-11 shrink-0 place-items-center rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
    </Panel>
  );
}
