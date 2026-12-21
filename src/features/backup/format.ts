export const BACKUP_FORMAT = 'groad-backup';
// Format de l'ancienne version (« OffRoad Nav »), toujours lisible.
export const LEGACY_BACKUP_FORMAT = 'offroad-nav-backup';
export const isBackupFormat = (format: unknown): boolean => format === BACKUP_FORMAT || format === LEGACY_BACKUP_FORMAT;
export const BACKUP_VERSION = 1;

// Limite de lecture d'une sauvegarde reçue (fichier compressé).
export const MAX_BACKUP_FILE_BYTES = 250 * 1024 * 1024;

export class BackupError extends Error {
  override name = 'BackupError';
}
