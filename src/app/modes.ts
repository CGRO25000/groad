import { useFlyoverStore } from '@/features/flyover/flyoverStore';
import { useEditorStore } from '@/features/routes/editorStore';
import { useRecorderStore } from '@/features/recording/recorderStore';
import { useNavStore } from '@/features/navigation/navStore';
import { useQuickNavStore } from '@/features/quicknav/quickNavStore';

export type Mode = 'editor' | 'recording' | 'navigation' | 'quick' | 'flyover';

// L'éditeur, l'enregistrement, la navigation, la recherche d'itinéraire et le survol 3D occupent le même espace : un seul à la fois.
export function busyReason(self: Mode): string | null {
  if (self !== 'editor' && useEditorStore.getState().active) return "Fermez d'abord l'édition du parcours en cours.";
  if (self !== 'recording' && useRecorderStore.getState().status !== 'idle') return "Terminez d'abord l'enregistrement en cours.";
  if (self !== 'navigation' && useNavStore.getState().status !== 'idle') return "Arrêtez d'abord la navigation en cours.";
  if (self !== 'quick' && useQuickNavStore.getState().active) return "Fermez d'abord la recherche d'itinéraire.";
  if (self !== 'flyover' && useFlyoverStore.getState().active) return "Arrêtez d'abord le survol 3D.";
  return null;
}
