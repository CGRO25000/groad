import { useSyncExternalStore } from 'react';
import { getLanguage, subscribeLanguage, type Language } from './i18n';

// Langue courante, réactive : un composant qui l'utilise s'affiche de nouveau quand elle change.
export function useLanguage(): Language {
  return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
}
