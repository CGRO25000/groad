import { create } from 'zustand';
import type { ParsedBackup } from './backup';

interface Pending {
  fileName: string;
  parsed: ParsedBackup;
}

// Sauvegarde lue et contrôlée, en attente de confirmation avant restauration.
interface BackupState {
  pending: Pending | null;
  open: (pending: Pending) => void;
  close: () => void;
}

export const useBackupStore = create<BackupState>()((set) => ({
  pending: null,
  open: (pending) => set({ pending }),
  close: () => set({ pending: null }),
}));
