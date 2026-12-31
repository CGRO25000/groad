import { useToastStore } from '@/components/toastStore';
import { useTracksStore } from '@/features/recording/tracksStore';
import { newId, useRoutesStore } from '@/features/routes/routesStore';
import { useDisplayStore } from '@/features/display/displayStore';
import { fileSlug, routeToGpx, trackToGpx } from './gpx';
import { routeToFit, trackToFit } from './fit';
import { ImportError, MAX_FILE_BYTES, parseGroadFile, toGroadFile, type Shared } from './groadFile';

export type ExportFormat = 'gpx' | 'groad' | 'fit';

export interface ExportFile<C extends string | Blob = string> {
  name: string;
  mime: string;
  content: C;
}

export function exportFile(item: Shared, format: ExportFormat): ExportFile<string | Blob> {
  const base = fileSlug(item.kind === 'route' ? item.route.name : item.track.name);
  if (format === 'fit') {
    const bytes = item.kind === 'route' ? routeToFit(item.route) : trackToFit(item.track);
    return { name: `${base}.fit`, mime: 'application/octet-stream', content: new Blob([bytes as BlobPart], { type: 'application/octet-stream' }) };
  }
  if (format === 'gpx') {
    return {
      name: `${base}.gpx`,
      mime: 'application/gpx+xml',
      content: item.kind === 'route' ? routeToGpx(item.route) : trackToGpx(item.track),
    };
  }
  return { name: `${base}.groad.json`, mime: 'application/json', content: toGroadFile(item) };
}

const toFile = (f: ExportFile<string | Blob>) => new File([f.content], f.name, { type: f.mime });

// Le menu de partage du système accepte-t-il ces fichiers ? Faux sur bien des ordinateurs et pour certains types de fichier.
export function canShareAll(files: ExportFile<string | Blob>[]): boolean {
  try {
    return typeof navigator.share === 'function' && navigator.canShare?.({ files: files.map(toFile) }) === true;
  } catch {
    return false;
  }
}

export const canShare = (f: ExportFile<string | Blob>): boolean => canShareAll([f]);

export function downloadFile(f: ExportFile<string | Blob>): void {
  const url = URL.createObjectURL(new Blob([f.content], { type: f.mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = f.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function shareAll(files: ExportFile<string | Blob>[], title: string): Promise<boolean> {
  try {
    await navigator.share({ files: files.map(toFile), title });
    return true;
  } catch (error) {
    // Fermer le menu de partage n'est pas une erreur.
    if ((error as DOMException)?.name === 'AbortError') return false;
    useToastStore.getState().push({ kind: 'error', message: 'Le partage a échoué : enregistrez le fichier puis envoyez-le.' });
    return false;
  }
}

export const shareFile = (f: ExportFile<string | Blob>, title: string): Promise<boolean> => shareAll([f], title);

// Ajoute à l'appareil un parcours ou une trace reçu d'un autre utilisateur.
export async function importFile(file: File): Promise<void> {
  const toast = useToastStore.getState().push;
  try {
    if (file.size > MAX_FILE_BYTES) throw new ImportError('Fichier trop volumineux.');
    const content = await file.text();
    // Un voyage ajoute plusieurs parcours : il passe par un écran de confirmation.
    if (/"kind"\s*:\s*"trip"/.test(content.slice(0, 400))) {
      (await import('@/features/trips/tripImport')).openTripFile(file.name, content);
      return;
    }
    const item = parseGroadFile(content, newId);
    if (item.kind === 'route') {
      if (await useRoutesStore.getState().save(item.route)) {
        useDisplayStore.getState().show('route', item.route.id);
        toast({ kind: 'success', message: `« ${item.route.name} » importé dans Mes parcours.` });
      }
    } else if (await useTracksStore.getState().save(item.track)) {
      useDisplayStore.getState().show('track', item.track.id);
      toast({ kind: 'success', message: `« ${item.track.name} » importé dans les traces enregistrées.` });
    }
  } catch (error) {
    toast({
      kind: 'error',
      message: error instanceof ImportError ? error.message : "Impossible d'importer ce fichier.",
    });
  }
}
