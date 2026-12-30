import { collectBackup, parseBackup, serializeBackup } from '@/features/backup/backup';
import { useBackupStore } from '@/features/backup/backupStore';
import { BackupError } from '@/features/backup/format';
import { deleteBackup, getBackup, putBackup, SyncApiError } from './syncApi';
import { decrypt, deriveSecrets, encrypt } from './syncCrypto';
import { useSyncStore } from './syncStore';

// Taille maximale d'une sauvegarde synchronisée (octets, avant chiffrement) : celle du service.
export const SYNC_MAX_BYTES = 8 * 1024 * 1024;

export class SyncError extends Error {}

const messageOf = (error: unknown): string => (error instanceof SyncApiError || error instanceof SyncError || error instanceof BackupError ? error.message : 'La synchronisation a échoué.');

// Envoie la sauvegarde chiffrée. Les photos n'en font pas partie : elles feraient dépasser la taille permise.
export async function pushBackup(code: string): Promise<string | null> {
  try {
    const secrets = await deriveSecrets(code);
    const data = await collectBackup();
    const file = await serializeBackup({ ...data, photos: [] });
    if (file.blob.size > SYNC_MAX_BYTES) throw new SyncError('La sauvegarde dépasse 8 Mo, même sans les photos : utilisez le fichier de sauvegarde.');
    const at = await putBackup(secrets.id, secrets.authKey, await encrypt(await file.blob.arrayBuffer(), secrets.encKey));
    useSyncStore.getState().markPush(at);
    return null;
  } catch (error) {
    return messageOf(error);
  }
}

// Récupère la sauvegarde synchronisée et ouvre l'écran de restauration : rien n'est remplacé sans confirmation.
export async function pullBackup(code: string): Promise<string | null> {
  try {
    const secrets = await deriveSecrets(code);
    const remote = await getBackup(secrets.id, secrets.authKey);
    let plain: ArrayBuffer;
    try {
      plain = await decrypt(remote, secrets.encKey);
    } catch {
      throw new SyncError('Impossible de déchiffrer la sauvegarde : code incorrect ou données altérées.');
    }
    const parsed = await parseBackup(new Blob([plain]));
    useSyncStore.getState().markPull(Date.now());
    useBackupStore.getState().open({ fileName: 'Synchronisation', parsed });
    return null;
  } catch (error) {
    return messageOf(error);
  }
}

// Efface la sauvegarde du serveur.
export async function removeRemote(code: string): Promise<string | null> {
  try {
    const secrets = await deriveSecrets(code);
    await deleteBackup(secrets.id, secrets.authKey);
    return null;
  } catch (error) {
    // Déjà absente : rien à effacer.
    if (error instanceof SyncApiError && error.status === 404) return null;
    return messageOf(error);
  }
}
