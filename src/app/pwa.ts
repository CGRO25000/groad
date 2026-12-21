import { registerSW } from 'virtual:pwa-register';
import { useToastStore } from '@/components/toastStore';
import { useGpsStore } from '@/features/gps/gpsStore';
import { useEditorStore } from '@/features/routes/editorStore';

// Le service worker n'est actif qu'en build de production (pas de cache parasite en développement).
export function setupPwa() {
  if (!import.meta.env.PROD) return;
  const { push } = useToastStore.getState();
  const update = registerSW({
    onNeedRefresh() {
      // Sans travail en cours, la nouvelle version s'applique seule ; sinon on laisse l'utilisateur choisir le moment.
      const busy = useEditorStore.getState().active || useGpsStore.getState().status !== 'off';
      if (!busy) {
        void update(true);
        return;
      }
      push({
        id: 'pwa-update',
        kind: 'info',
        message: 'Une nouvelle version est disponible.',
        sticky: true,
        action: { label: 'Mettre à jour', run: () => void update(true) },
      });
    },
    onOfflineReady() {
      push({ id: 'pwa-offline', kind: 'success', message: "L'application démarre désormais sans connexion." });
    },
  });
}
