import { useEffect } from 'react';
import { useToastStore } from '@/components/toastStore';
import { BackupError, LEGACY_BACKUP_FORMAT, BACKUP_FORMAT, MAX_BACKUP_FILE_BYTES } from '@/features/backup/format';
import { useBackupStore } from '@/features/backup/backupStore';
import { runCompute } from '@/lib/compute';
import { importFile } from './exchangeActions';
import { useImportStore } from './importStore';
import { MAX_FILE_BYTES } from './groadFile';

const GEO_NAME = /\.(gpx|kml)$/i;

const isError = (error: unknown, name: string): error is Error => error instanceof Error && error.name === name;

async function isBackup(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (head[0] === 0x1f && head[1] === 0x8b) return true;
  const start = await file.slice(0, 120).text();
  return start.includes(BACKUP_FORMAT) || start.includes(LEGACY_BACKUP_FORMAT);
}

// Ouvre un fichier reçu : une sauvegarde et les GPX/KML passent par un écran de confirmation, un fichier Groad est importé directement.
export async function openFile(file: File): Promise<void> {
  const toast = useToastStore.getState().push;
  if (await isBackup(file)) {
    try {
      if (file.size > MAX_BACKUP_FILE_BYTES) throw new BackupError('Fichier trop volumineux.');
      const { parseBackup } = await import('@/features/backup/backup');
      useBackupStore.getState().open({ fileName: file.name, parsed: await parseBackup(file) });
    } catch (error) {
      toast({ kind: 'error', message: error instanceof BackupError ? error.message : 'Impossible de lire cette sauvegarde.' });
    }
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    toast({ kind: 'error', message: 'Fichier trop volumineux (15 Mo maximum).' });
    return;
  }
  const text = await file.text();
  if (GEO_NAME.test(file.name) || text.trimStart().startsWith('<')) {
    try {
      const parsed = await runCompute({ kind: 'geo', text }, async () => (await import('./geoFiles')).parseGeoFile(text));
      useImportStore.getState().open({ fileName: file.name, parsed });
    } catch (error) {
      toast({ kind: 'error', message: isError(error, 'GeoFileError') ? error.message : 'Impossible de lire ce fichier.' });
    }
    return;
  }
  await importFile(file);
}

// Un fichier déposé sur la fenêtre (ordinateur) s'ouvre comme un fichier choisi.
export function useFileDrop(): void {
  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') === true;
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      const file = e.dataTransfer?.files[0];
      if (file) void openFile(file);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
}
