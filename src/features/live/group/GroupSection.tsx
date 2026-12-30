import { Link2, Plus, Users, X } from 'lucide-react';
import { useState } from 'react';
import { useNow } from '@/app/useNow';
import { useToastStore } from '@/components/toastStore';
import { publicLink } from '@/features/cloud/config';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useMapStore } from '@/features/map/mapStore';
import { formatDistance } from '@/lib/format';
import { t } from '@/i18n/i18n';
import { ageText, idsFromText } from '../liveCore';
import { useLiveStore } from '../liveStore';
import { farthest, groupLink, ridersOf } from './groupCore';
import { MEMBER_COLORS, useGroupStore } from './groupStore';

const BUTTON = 'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';
const FIELD = 'min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent';

// Sortie de groupe : chacun partage sa position, chacun colle les liens des autres ; tout le monde se voit sur la carte.
export function GroupSection() {
  const members = useGroupStore((s) => s.members);
  const snapshots = useGroupStore((s) => s.snapshots);
  const fetchedAt = useGroupStore((s) => s.fetchedAt);
  const error = useGroupStore((s) => s.error);
  const myId = useLiveStore((s) => s.session?.id ?? null);
  const fix = useGpsStore((s) => s.fix);
  const now = useNow(5000);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const toast = useToastStore.getState().push;

  const riders = ridersOf(members, snapshots, fix ? [fix.lng, fix.lat] : null, now, fetchedAt, fetchedAt > 0);
  const last = riders.length > 1 ? farthest(riders) : null;
  const ids = myId ? [myId, ...members.map((m) => m.id)] : members.map((m) => m.id);

  const add = () => {
    const found = idsFromText(text);
    if (found.length === 0) return setNote(t('Aucun lien de suivi reconnu dans ce texte.'));
    const added = useGroupStore.getState().add(found.filter((id) => id !== myId));
    setText('');
    setNote(added === 0 ? t('Déjà dans le groupe.') : null);
  };

  const copyGroup = async () => {
    try {
      await navigator.clipboard.writeText(groupLink(publicLink().origin, publicLink().base, ids));
      toast({ kind: 'success', message: t('Lien du groupe copié.') });
    } catch {
      toast({ kind: 'error', message: t('Copie impossible.') });
    }
  };

  return (
    <section className="space-y-3 border-t border-line pt-4" aria-label={t('Sortie de groupe')}>
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Users className="size-4 text-accent" aria-hidden="true" />
        {t('Sortie de groupe')}
      </h3>
      <p className="text-xs text-muted">{t('Collez le lien de suivi de chaque membre pour le voir sur la carte. Chacun démarre son propre partage en direct.')}</p>
      <div className="flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t('Membre à ajouter')}</span>
          <input type="text" value={text} placeholder={t('Coller un lien de suivi')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} className={FIELD} />
        </label>
        <button type="button" onClick={add} disabled={text.trim() === '' || members.length >= 10} className={`${BUTTON} shrink-0 px-4 disabled:opacity-50`}>
          <Plus className="size-4" aria-hidden="true" />
          {t('Ajouter')}
        </button>
      </div>
      {note && (
        <p role="status" className="text-xs text-muted">
          {note}
        </p>
      )}
      {error && members.length > 0 && (
        <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
      {riders.length > 0 && (
        <ul className="space-y-2">
          {riders.map((rider, index) => (
            <li key={rider.id} className="flex items-center gap-2 rounded-2xl bg-surface-2 p-2 pl-3">
              <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: MEMBER_COLORS[index % MEMBER_COLORS.length] }} />
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium">{rider.name}</p>
                <p className={`text-xs ${rider.lateMs !== null ? 'text-danger' : 'text-muted'}`}>
                  {rider.lateMs !== null
                    ? t('Heure de retour dépassée de {min} min', { min: Math.floor(rider.lateMs / 60_000) })
                    : rider.ended
                      ? t('Partage terminé')
                      : rider.lngLat === null
                        ? t('Pas encore de position')
                        : [rider.distanceM !== null ? formatDistance(rider.distanceM) : null, rider.ageMs !== null ? ageText(rider.ageMs) : null, rider.speedMs !== null ? `${Math.round(rider.speedMs * 3.6)} km/h` : null].filter(Boolean).join(' · ')}
                </p>
              </div>
              {rider.lngLat && (
                <button
                  type="button"
                  onClick={() => useMapStore.getState().map?.flyTo({ center: rider.lngLat!, zoom: 15 })}
                  className="min-h-11 shrink-0 rounded-xl bg-surface px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {t('Centrer')}
                </button>
              )}
              <button type="button" aria-label={t('Retirer {name}', { name: rider.name })} onClick={() => useGroupStore.getState().remove(rider.id)} className="grid size-11 shrink-0 place-items-center rounded-xl focus-visible:outline-2 focus-visible:outline-accent">
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {last && last.distanceM !== null && last.distanceM > 0 && (
        <p role="status" className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          {t('Le plus éloigné : {name}, à {distance}.', { name: last.name, distance: formatDistance(last.distanceM) })}
        </p>
      )}
      {ids.length > 1 && (
        <button type="button" onClick={() => void copyGroup()} className={`${BUTTON} w-full`}>
          <Link2 className="size-4" aria-hidden="true" />
          {t('Copier le lien du groupe')}
        </button>
      )}
    </section>
  );
}
