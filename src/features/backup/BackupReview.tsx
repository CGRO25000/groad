import { ArchiveRestore, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useToastStore } from '@/components/toastStore';
import { useDialogKeys } from '@/components/useDialogKeys';
import { applyBackup, countsOf, describeCounts } from './backup';
import { useBackupStore } from './backupStore';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

// Confirmation d'une restauration : contenu du fichier, puis fusion avec ce qui existe déjà sur l'appareil.
export default function BackupReview() {
  const pending = useBackupStore((s) => s.pending);
  const closeDialog = useBackupStore((s) => s.close);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogKeys(closeDialog, closeRef);
  const [withSettings, setWithSettings] = useState(true);
  const [busy, setBusy] = useState(false);
  if (!pending) return null;

  const { data, exportedAt, skipped } = pending.parsed;
  const counts = countsOf(data);
  const hasSettings = data.settings !== null || (data.garage?.vehicles.length ?? 0) > 0;
  const close = () => useBackupStore.getState().close();
  const date = exportedAt ? new Date(exportedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null;

  const run = async () => {
    setBusy(true);
    const toast = useToastStore.getState().push;
    try {
      const result = await applyBackup(pending.parsed, { settings: withSettings });
      close();
      const kept = result.kept.routes + result.kept.tracks + result.kept.trips + result.kept.photos + result.kept.marks;
      toast({
        kind: 'success',
        message: `Restauré : ${describeCounts(result.added)}.${kept > 0 ? ` ${kept} élément${kept > 1 ? 's' : ''} déjà présent${kept > 1 ? 's' : ''} conservé${kept > 1 ? 's' : ''}.` : ''}${result.routerSkipped ? " Adresse du serveur d'itinéraire non reprise : vérifiez-la dans les réglages." : ''}`,
      });
    } catch {
      toast({ kind: 'error', message: "La restauration a échoué : le stockage de l'appareil est peut-être plein. Rien n'a été supprimé." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label="Restaurer une sauvegarde"
      className="animate-sheet fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col rounded-t-3xl bg-surface text-fg shadow-2xl ring-1 ring-line md:inset-x-auto md:top-1/2 md:left-1/2 md:w-[26rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl"
    >
      <header className="flex items-center gap-3 px-5 pt-4 pb-2">
        <ArchiveRestore className="size-5 shrink-0 text-accent" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">Restaurer une sauvegarde</h2>
        <button type="button" ref={closeRef} aria-label="Annuler la restauration" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
          <X className="size-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 pb-3">
        <p className="text-sm">
          {pending.fileName}
          {date && <span className="text-muted"> · faite le {date}</span>}
        </p>
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm">Contenu : {describeCounts(counts)}.</p>
        {hasSettings && (
          <label className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={withSettings}
              onChange={(e) => setWithSettings(e.target.checked)}
              className="size-5 shrink-0 accent-[var(--color-accent)]"
            />
            <span>Appliquer aussi les réglages et ajouter les véhicules du garage</span>
          </label>
        )}
        <p className="text-xs text-muted">
          Les éléments sont ajoutés à ceux de cet appareil. Un élément déjà présent (même identifiant) est conservé tel quel et rien n'est supprimé. Les autorisations d'envoi de données (itinéraire, adresses, analyse, météo) et l'adresse du serveur d'itinéraire ne sont jamais restaurées : redonnez-les dans les paramètres si besoin. Les cartes hors ligne ne sont pas incluses.
        </p>
        {skipped > 0 && <p className="text-xs text-danger">{plural(skipped, 'élément illisible ignoré', 'éléments illisibles ignorés')}.</p>}
      </div>

      <footer className="px-5 pt-1 pb-[calc(var(--safe-bottom)+1rem)]">
        <button
          type="button"
          disabled={busy || (counts.routes + counts.tracks + counts.trips + counts.photos + counts.marks === 0 && !(hasSettings && withSettings))}
          onClick={() => void run()}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-lg font-bold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
        >
          {busy ? 'Restauration…' : 'Restaurer'}
        </button>
      </footer>
    </section>
  );
}
