import { useToastStore } from '@/components/toastStore';
import { storageKey } from '@/features/account/namespace';
import { useUiStore } from '@/app/uiStore';
import { useNavStore } from '@/features/navigation/navStore';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';
import { useRecorderStore } from '@/features/recording/recorderStore';
import { useEditorStore } from '@/features/routes/editorStore';
import { lastBackupAt } from './lastBackup';

const DAY_MS = 86_400_000;
export const REMIND_AFTER_DAYS = 30;
const SNOOZE_DAYS = 14;
const snoozeKey = () => storageKey('backupSnooze');
const MIN_ITEMS_FIRST = 3;

export interface ReminderInput {
  now: number;
  lastBackup: number | null;
  snoozedUntil: number | null;
  items: number;
}

// Rappel discret : jamais plus d'une fois par quinzaine, seulement s'il y a de quoi perdre.
export function shouldRemind({ now, lastBackup, snoozedUntil, items }: ReminderInput): boolean {
  if (snoozedUntil !== null && now < snoozedUntil) return false;
  if (lastBackup === null) return items >= MIN_ITEMS_FIRST;
  return items >= 1 && now - lastBackup > REMIND_AFTER_DAYS * DAY_MS;
}

function readSnooze(): number | null {
  try {
    const v = Number(localStorage.getItem(snoozeKey()));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function writeSnooze(until: number): void {
  try {
    localStorage.setItem(snoozeKey(), String(until));
  } catch {
    /* stockage indisponible : le rappel pourra revenir au prochain lancement */
  }
}

// Une fois l'application installée dans ses habitudes (quelques secondes après le lancement), rappelle de sauvegarder.
// Jamais en pleine navigation, enregistrement ou création de parcours : le rappel attend la fin.
export function startBackupReminder(): () => void {
  const attempt = () => {
    if (busy()) {
      timer = setTimeout(attempt, 60_000);
      return;
    }
    void remind();
  };
  let timer = setTimeout(attempt, 15_000);
  return () => clearTimeout(timer);
}

const busy = (): boolean =>
  useNavStore.getState().status !== 'idle' || useRecorderStore.getState().status !== 'idle' || useEditorStore.getState().active || useQuickNavStore.getState().active;

async function remind(): Promise<void> {
  const now = Date.now();
  const last = lastBackupAt();
  const snoozedUntil = readSnooze();
  if (snoozedUntil !== null && now < snoozedUntil) return;
  let items: number;
  try {
    const { db } = await import('@/db/db');
    items = (await db.routes.count()) + (await db.tracks.count());
  } catch {
    return;
  }
  if (!shouldRemind({ now, lastBackup: last, snoozedUntil, items })) return;
  writeSnooze(now + SNOOZE_DAYS * DAY_MS);
  const days = last === null ? null : Math.floor((now - last) / DAY_MS);
  useToastStore.getState().push({
    id: 'backup-reminder',
    kind: 'info',
    message: days === null ? 'Vos parcours ne sont pas sauvegardés : un fichier suffit pour les retrouver.' : `Dernière sauvegarde il y a ${days} jours.`,
    action: {
      label: 'Sauvegarder',
      run: () => {
        if (useUiStore.getState().panel !== 'settings') useUiStore.getState().togglePanel('settings');
      },
    },
  });
}
