import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'error';

export interface Toast {
  id: string;
  kind: ToastKind;
  message: string;
  action?: { label: string; run: () => void };
  // Reste affiché tant que l'utilisateur ne l'a pas fermé.
  sticky?: boolean;
  durationMs?: number;
}

interface ToastState {
  toasts: Toast[];
  push: (toast: Omit<Toast, 'id'> & { id?: string }) => string;
  dismiss: (id: string) => void;
}

const AUTO_DISMISS_MS = 6000;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let counter = 0;

export const useToastStore = create<ToastState>()((set, get) => ({
  toasts: [],
  push: (toast) => {
    const id = toast.id ?? `toast-${++counter}`;
    clearTimeout(timers.get(id));
    set((s) => ({ toasts: [...s.toasts.filter((t) => t.id !== id), { ...toast, id }] }));
    if (!toast.sticky) timers.set(id, setTimeout(() => get().dismiss(id), toast.durationMs ?? AUTO_DISMISS_MS));
    return id;
  },
  dismiss: (id) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));
