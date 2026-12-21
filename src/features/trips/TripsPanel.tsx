import { Panel } from '@/components/Panel';
import { TripDetail } from './TripDetail';
import { TripsList } from './TripsList';
import { useTripsUiStore } from './tripsUiStore';

// Voyages : liste, puis le voyage ouvert avec ses étapes, réglages, statistiques, préparatifs et partage.
export default function TripsPanel() {
  const openId = useTripsUiStore((s) => s.openId);
  if (openId) {
    return (
      <Panel title="Voyage" peek>
        <TripDetail id={openId} onBack={() => useTripsUiStore.getState().close()} />
      </Panel>
    );
  }
  return (
    <Panel title="Voyages">
      <TripsList onOpen={(id) => useTripsUiStore.getState().open(id)} />
    </Panel>
  );
}
