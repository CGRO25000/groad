import { Archive, ArchiveRestore, Download, FileCheck2, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PanelSection } from '@/components/Panel';
import { useToastStore } from '@/components/toastStore';
import { canShare, downloadFile, shareFile } from '@/features/exchange/exchangeActions';
import { openFile } from '@/features/exchange/importFlow';
import { collectBackup, countsOf, describeCounts, lastBackupAt, markBackup, serializeBackup, type BackupFile } from './backup';
import { canPickFile, chosenFileName, forgetChosenFile, writeBackupFile } from './fileTarget';

const BUTTON =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50';

const formatSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`);

const formatDay = (at: number) => new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

interface Prepared {
  file: BackupFile;
  summary: string;
}

// Sauvegarde et restauration complètes : un seul fichier, produit et relu sur l'appareil, sans serveur.
export function BackupSection() {
  const [busy, setBusy] = useState(false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [last, setLast] = useState(lastBackupAt);
  const [chosen, setChosen] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToastStore.getState().push;
  const pickable = canPickFile();

  useEffect(() => {
    if (pickable) void chosenFileName().then(setChosen);
  }, [pickable]);

  const prepare = async () => {
    setBusy(true);
    try {
      const data = await collectBackup();
      setPrepared({ file: await serializeBackup(data), summary: describeCounts(countsOf(data)) });
    } catch {
      toast({ kind: 'error', message: 'Impossible de préparer la sauvegarde : le stockage local est inaccessible ou la mémoire manque.' });
    } finally {
      setBusy(false);
    }
  };

  const done = () => {
    markBackup();
    setLast(lastBackupAt());
  };

  const exportable = prepared ? { name: prepared.file.name, mime: prepared.file.mime, content: prepared.file.blob } : null;

  const saveToChosenFile = async (forceChoose: boolean) => {
    if (!prepared) return;
    const outcome = await writeBackupFile(prepared.file.blob, prepared.file.name, forceChoose);
    if (outcome === 'written') {
      done();
      setChosen(await chosenFileName());
      toast({ kind: 'success', message: 'Sauvegarde écrite dans votre fichier.' });
    } else if (outcome === 'denied') {
      toast({ kind: 'error', message: "Écriture refusée par le navigateur : choisissez le fichier à nouveau ou utilisez « Enregistrer »." });
    }
  };

  return (
    <PanelSection title="Sauvegarde">
      <p className="mb-3 text-sm text-muted">
        Un seul fichier avec vos parcours, traces, voyages, photos, réglages, véhicules et retours de difficulté. Il reste sur votre appareil, sans serveur. Les cartes hors ligne et les autorisations d'envoi de données n'y sont pas incluses.
      </p>
      <p className="mb-3 text-sm">{last ? `Dernière sauvegarde : ${formatDay(last)}.` : 'Aucune sauvegarde faite depuis cet appareil.'}</p>
      <div className="space-y-2">
        <button type="button" disabled={busy} onClick={() => void prepare()} className={`${BUTTON} w-full`}>
          <Archive className="size-4" aria-hidden="true" />
          {busy ? 'Préparation…' : 'Préparer une sauvegarde'}
        </button>
        {prepared && exportable && (
          <div role="status" className="space-y-2 rounded-2xl bg-surface-2/60 p-3 ring-1 ring-line">
            <p className="text-sm">
              Prête : {prepared.summary} ({formatSize(prepared.file.blob.size)}).
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadFile(exportable);
                  done();
                }}
                className={`${BUTTON} flex-1`}
              >
                <Download className="size-4" aria-hidden="true" />
                Enregistrer
              </button>
              {canShare(exportable) && (
                <button
                  type="button"
                  onClick={() => {
                    void shareFile(exportable, 'Sauvegarde Groad').then((shared) => {
                      if (shared) done();
                    });
                  }}
                  className={`${BUTTON} flex-1`}
                >
                  <Share2 className="size-4" aria-hidden="true" />
                  Partager
                </button>
              )}
            </div>
            {pickable && (
              <div className="flex gap-2">
                <button type="button" onClick={() => void saveToChosenFile(false)} className={`${BUTTON} min-w-0 flex-1`}>
                  <FileCheck2 className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{chosen ? `Mettre à jour ${chosen}` : 'Écrire dans un fichier'}</span>
                </button>
                {chosen && (
                  <button
                    type="button"
                    onClick={() => {
                      void forgetChosenFile().then(() => setChosen(null));
                    }}
                    className={BUTTON}
                  >
                    Oublier
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <button type="button" onClick={() => input.current?.click()} className={`${BUTTON} w-full`}>
          <ArchiveRestore className="size-4" aria-hidden="true" />
          Restaurer une sauvegarde
        </button>
        <input
          ref={input}
          type="file"
          accept=".gz,.json,application/gzip,application/x-gzip,application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void openFile(file);
          }}
        />
      </div>
    </PanelSection>
  );
}
