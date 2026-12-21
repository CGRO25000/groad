import { create } from 'zustand';

interface ScanState {
  open: boolean;
  show: () => void;
  hide: () => void;
}

export const useScanStore = create<ScanState>()((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));
