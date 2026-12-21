import { storageNs } from '@/features/account/namespace';

// File System Access API (Chrome, Edge sur ordinateur) : une sauvegarde réécrite dans un fichier choisi une fois pour toutes.
// Le navigateur redemande l'autorisation d'écriture à chaque session ; rien ne sort de l'appareil.

interface WritableLike {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

interface FileHandleLike {
  name: string;
  createWritable(): Promise<WritableLike>;
  queryPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
}

type PickerWindow = Window & {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileHandleLike>;
};

const DB_SUFFIX = '-handles';
const STORE = 'handles';
const KEY = 'backup';

export const canPickFile = (): boolean => typeof window !== 'undefined' && typeof (window as PickerWindow).showSaveFilePicker === 'function';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(`${storageNs()}${DB_SUFFIX}`, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readHandle(): Promise<FileHandleLike | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(KEY);
    request.onsuccess = () => resolve((request.result as FileHandleLike | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
}

async function writeHandle(handle: FileHandleLike | null): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    if (handle) tx.objectStore(STORE).put(handle, KEY);
    else tx.objectStore(STORE).delete(KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Nom du fichier de sauvegarde déjà choisi, s'il y en a un.
export async function chosenFileName(): Promise<string | null> {
  if (!canPickFile()) return null;
  try {
    return (await readHandle())?.name ?? null;
  } catch {
    return null;
  }
}

export async function forgetChosenFile(): Promise<void> {
  try {
    await writeHandle(null);
  } catch {
    /* rien à oublier */
  }
}

export type WriteOutcome = 'written' | 'cancelled' | 'denied';

// Écrit la sauvegarde dans le fichier choisi (à choisir au premier usage). À appeler depuis un geste de l'utilisateur.
export async function writeBackupFile(blob: Blob, suggestedName: string, forceChoose = false): Promise<WriteOutcome> {
  const picker = (window as PickerWindow).showSaveFilePicker;
  if (!picker) return 'denied';
  let handle = forceChoose ? null : await readHandle().catch(() => null);
  try {
    if (handle) {
      const mode = { mode: 'readwrite' } as const;
      const granted = (await handle.queryPermission?.(mode)) === 'granted' || (await handle.requestPermission?.(mode)) === 'granted';
      if (!granted) return 'denied';
    } else {
      handle = await picker.call(window, {
        suggestedName,
        types: [{ description: 'Sauvegarde Groad', accept: { 'application/gzip': ['.gz'], 'application/json': ['.json'] } }],
      });
      await writeHandle(handle).catch(() => {});
    }
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return 'written';
  } catch (error) {
    // Fermer la fenêtre de choix n'est pas une erreur.
    if ((error as DOMException)?.name === 'AbortError') return 'cancelled';
    return 'denied';
  }
}
