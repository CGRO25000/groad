import { storageKey } from '@/features/account/namespace';

const lastBackupKey = () => storageKey('lastBackup');

export function lastBackupAt(): number | null {
  try {
    const v = Number(localStorage.getItem(lastBackupKey()));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function markBackup(at = Date.now()): void {
  try {
    localStorage.setItem(lastBackupKey(), String(at));
  } catch {
    /* stockage indisponible : le rappel restera affiché */
  }
}
