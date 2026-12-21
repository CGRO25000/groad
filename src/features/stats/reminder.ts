import { useUiStore } from '@/app/uiStore';
import { storageKey } from '@/features/account/namespace';
import { useToastStore } from '@/components/toastStore';
import { useGarageStore } from '@/features/garage/garageStore';
import { useTracksStore } from '@/features/recording/tracksStore';
import { dueMaintenance } from './maintenanceView';

const DAY = 86_400_000;

function shown(): number {
  try {
    return Number(localStorage.getItem(storageKey('maintenanceReminder'))) || 0;
  } catch {
    return 0;
  }
}

// Une fois par jour au plus, signale les entretiens échus ou proches, dès que les traces sont chargées.
export function bootMaintenanceReminder(): void {
  const check = () => {
    const now = Date.now();
    if (now - shown() < DAY) return;
    const due = dueMaintenance(useGarageStore.getState().vehicles, useTracksStore.getState().tracks, now);
    if (due.length === 0) return;
    try {
      localStorage.setItem(storageKey('maintenanceReminder'), String(now));
    } catch {
      /* stockage indisponible : le rappel reviendra au prochain lancement */
    }
    const first = due[0];
    const more = due.reduce((n, d) => n + d.views.length, 0) - 1;
    useToastStore.getState().push({
      id: 'maintenance',
      kind: 'info',
      sticky: true,
      message: `Entretien à prévoir — ${first.vehicle.name} : ${first.views[0].item.name}${more > 0 ? ` (+ ${more} autre${more > 1 ? 's' : ''})` : ''}.`,
      action: { label: 'Voir', run: () => useUiStore.getState().togglePanel('stats') },
    });
  };
  if (useTracksStore.getState().loaded) {
    check();
    return;
  }
  const unsubscribe = useTracksStore.subscribe((s) => {
    if (!s.loaded) return;
    unsubscribe();
    check();
  });
}
