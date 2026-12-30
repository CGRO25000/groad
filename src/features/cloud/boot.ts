import { bootAuth } from './auth';
import { cloudConfigured } from './config';
import { startUsageEvents } from './usageEvents';

// Démarre ce qui dépend du service en ligne : reprise de la session et statistiques d'usage. Sans service configuré, rien ne démarre.
export function bootCloud(): () => void {
  if (!cloudConfigured) return () => {};
  bootAuth();
  return startUsageEvents();
}
