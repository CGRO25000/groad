import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '@/features/account/namespace';

interface WelcomeState {
  done: boolean;
  finish: () => void;
}

export const useWelcomeStore = create<WelcomeState>()(
  persist(
    (set) => ({
      done: false,
      finish: () => set({ done: true }),
    }),
    { name: storageKey('welcome'), version: 1 },
  ),
);
