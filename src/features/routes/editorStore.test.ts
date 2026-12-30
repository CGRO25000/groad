import { beforeEach, describe, expect, it } from 'vitest';
import { legKey, pointKey } from '@/features/routing/path';
import { profileKey } from '@/features/routing/profiles';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { useEditorStore } from './editorStore';
import type { Route } from './types';

const store = () => useEditorStore.getState();
const A: [number, number] = [7.1, 47.2];
const B: [number, number] = [7.2, 47.2];
const C: [number, number] = [7.2, 47.3];
const D: [number, number] = [7.1, 47.3];

beforeEach(() => {
  store().close();
  store().start();
});

describe('editorStore', () => {
  it('ajoute des points et annule / rétablit', () => {
    store().addPoint(A);
    store().addPoint(B);
    expect(store().points).toEqual([A, B]);

    store().undo();
    expect(store().points).toEqual([A]);
    store().redo();
    expect(store().points).toEqual([A, B]);

    store().undo();
    store().addPoint(C);
    expect(store().future).toHaveLength(0);
  });

  it('insère un point intermédiaire et le sélectionne', () => {
    store().addPoint(A);
    store().addPoint(C);
    store().insertPoint(1, B);
    expect(store().points).toEqual([A, B, C]);
    expect(store().selected).toBe(1);
  });

  it('déplace un point avec une seule entrée d’historique', () => {
    store().addPoint(A);
    store().addPoint(B);
    store().beginMove();
    store().movePoint(1, C);
    store().movePoint(1, D);
    expect(store().points).toEqual([A, D]);
    store().undo();
    expect(store().points).toEqual([A, B]);
  });

  it('supprime un point et rouvre la boucle sous trois points', () => {
    for (const p of [A, B, C]) store().addPoint(p);
    store().toggleClosed();
    expect(store().closed).toBe(true);
    store().removePoint(2);
    expect(store().points).toEqual([A, B]);
    expect(store().closed).toBe(false);
  });

  it('place un point sous le viseur d’un coup, annulable, en le gardant sélectionné', () => {
    for (const p of [A, B, C]) store().addPoint(p);
    store().relocatePoint(1, D);
    expect(store().points).toEqual([A, D, C]);
    expect(store().selected).toBe(1);
    store().undo();
    expect(store().points).toEqual([A, B, C]);
  });

  it('active le viseur sans toucher au tracé, et le coupe à la fermeture', () => {
    store().addPoint(A);
    store().setAiming(true);
    expect(store().aiming).toBe(true);
    expect(store().dirty).toBe(true);
    expect(store().past).toHaveLength(1);
    store().close();
    expect(store().aiming).toBe(false);
  });

  it('refuse de fermer une boucle avec moins de trois points', () => {
    store().addPoint(A);
    store().addPoint(B);
    store().toggleClosed();
    expect(store().closed).toBe(false);
  });

  it('inverse le sens du parcours', () => {
    for (const p of [A, B, C]) store().addPoint(p);
    store().reverse();
    expect(store().points).toEqual([C, B, A]);
  });

  it('efface tout et permet de revenir en arrière', () => {
    store().addPoint(A);
    store().addPoint(B);
    store().clear();
    expect(store().points).toEqual([]);
    store().undo();
    expect(store().points).toEqual([A, B]);
  });

  it('reprend un parcours existant sans le marquer modifié', () => {
    const route: Route = {
      id: 'r1',
      name: 'Col',
      activity: 'moto',
      points: [A, B],
      closed: false,
      stats: { distanceM: 1, ascentM: null, descentM: null, minEleM: null, maxEleM: null, durationS: 1 },
      profile: { stepM: 20, ele: [1, 2, 3] },
      createdAt: 1,
      updatedAt: 2,
    };
    store().startFrom(route);
    expect(store()).toMatchObject({ active: true, routeId: 'r1', name: 'Col', activity: 'moto', dirty: false });
    expect(store().profile.status).toBe('ready');
    store().addPoint(C);
    expect(store().dirty).toBe(true);
  });

  it('se ferme en réinitialisant l’état', () => {
    store().addPoint(A);
    store().close();
    expect(store()).toMatchObject({ active: false, points: [] });
  });
});

describe('editorStore — itinéraire automatique', () => {
  const engine = () => profileKey(store().activity, store().terrain);
  const routed = {
    coords: [A, [7.15, 47.21], B] as [number, number][],
    distanceM: 10,
    split: { road: 0, track: 10, path: 0 },
    surface: [[0, 'track']] as [number, 'track'][],
  };

  it('démarre avec une préférence terrain', () => {
    expect(store().terrain).toBe(70);
  });

  it('met chaque segment en attente puis le remplace par le tracé calculé', () => {
    store().addPoint(A);
    store().addPoint(B);
    expect(store().path.segments.map((s) => s.state)).toEqual(['pending']);

    store().setLeg(legKey(A, B, engine()), routed);
    expect(store().path.segments[0].state).toBe('routed');
    expect(store().path.coords).toContainEqual([7.15, 47.21]);
    expect(store().path.pending).toBe(0);
  });

  it('marque les échecs et permet de réessayer', () => {
    store().addPoint(A);
    store().addPoint(B);
    store().setLeg(legKey(A, B, engine()), 'failed');
    store().setRoutingError('Aucun chemin');
    expect(store().path.failed).toBe(1);

    store().clearFailed();
    expect(store().path.pending).toBe(1);
    expect(store().routingError).toBeNull();
  });

  it('recalcule quand le véhicule ou la préférence change, et réutilise les tronçons connus', () => {
    store().addPoint(A);
    store().addPoint(B);
    store().setLeg(legKey(A, B, engine()), routed);

    store().setTerrain(20);
    expect(store().path.pending).toBe(1);
    store().setTerrain(70);
    expect(store().path.pending).toBe(0);

    store().setActivity('vtt');
    expect(store().path.pending).toBe(1);
  });

  it('évite péages et autoroutes : un autre réglage recalcule, le même réutilise les tronçons', () => {
    store().addPoint(A);
    store().addPoint(B);
    store().setLeg(legKey(A, B, engine()), routed);
    expect(store().avoid).toEqual({});

    store().setAvoid({ tolls: true, motorways: false });
    expect(store().avoid).toEqual({ tolls: true });
    expect(store().dirty).toBe(true);
    expect(store().path.pending).toBe(1);

    store().setLeg(legKey(A, B, profileKey(store().activity, store().terrain, store().difficulty, { tolls: true })), routed);
    expect(store().path.pending).toBe(0);
    store().setAvoid({});
    expect(store().path.pending).toBe(0);
  });

  it('reprend le réglage d’évitement d’un parcours et de son brouillon', () => {
    const route: Route = {
      id: 'r2',
      name: 'Sans autoroute',
      activity: '4x4',
      points: [A, B],
      closed: false,
      avoid: { motorways: true },
      legs: [{ coords: [A, B], split: { road: 0, track: 10, path: 0 } }],
      stats: { distanceM: 1, ascentM: null, descentM: null, minEleM: null, maxEleM: null, durationS: 1 },
      profile: null,
      createdAt: 1,
      updatedAt: 2,
    };
    store().startFrom(route);
    expect(store().avoid).toEqual({ motorways: true });
    expect(store().path.pending).toBe(0);
    store().setAvoid({});
    expect(store().path.pending).toBe(1);

    store().restore({ key: 'editor', updatedAt: 1, routeId: null, createdAt: null, name: 'x', activity: 'moto', points: [A, B], closed: false, avoid: { tolls: true, motorways: false } });
    expect(store().avoid).toEqual({ tolls: true });
  });

  it('démarre un parcours avec les réglages d’évitement par défaut', () => {
    useSettingsStore.setState({ avoidTolls: true, avoidMotorways: false });
    store().start();
    expect(store().avoid).toEqual({ tolls: true });
    useSettingsStore.setState({ avoidTolls: false, avoidMotorways: false });
    store().start();
    expect(store().avoid).toEqual({});
  });

  it('arrondit la préférence terrain par pas de 10', () => {
    store().setTerrain(43);
    expect(store().terrain).toBe(40);
  });

  it('déplace un point en rendant provisoire le tronçon voisin', () => {
    store().addPoint(A);
    store().addPoint(B);
    store().setLeg(legKey(A, B, engine()), routed);
    store().beginMove();
    store().movePoint(1, C);
    expect(store().path.segments[0].state).toBe('pending');
    expect(store().path.coords).toEqual([A, C]);
  });

  it('restaure un brouillon avec sa préférence, ses libellés et son arrivée en attente', () => {
    store().restore({
      key: 'editor',
      updatedAt: 1,
      routeId: null,
      createdAt: null,
      name: 'x',
      activity: 'moto',
      points: [A, B],
      closed: false,
      terrain: 30,
      labels: { [pointKey(A)]: 'Maison' },
      pendingEnd: null,
    });
    expect(store()).toMatchObject({ terrain: 30, activity: 'moto', labels: { [pointKey(A)]: 'Maison' } });
    expect(store().path.segments[0].state).toBe('pending');
  });
});

describe('editorStore — départ et arrivée par adresse', () => {
  it('définit le départ puis l’arrivée avec leurs libellés', () => {
    store().setEndpoint('start', A, 'Gare de Bienne');
    expect(store().points).toEqual([A]);
    store().setEndpoint('end', B, 'Place Centrale');
    expect(store().points).toEqual([A, B]);
    expect(store().labels[pointKey(A)]).toBe('Gare de Bienne');
    expect(store().labels[pointKey(B)]).toBe('Place Centrale');
  });

  it('garde l’arrivée en attente tant que le départ manque, puis l’ajoute', () => {
    store().setEndpoint('end', B, 'Arrivée');
    expect(store().points).toEqual([]);
    expect(store().pendingEnd).toEqual(B);

    store().setEndpoint('start', A);
    expect(store().points).toEqual([A, B]);
    expect(store().pendingEnd).toBeNull();
  });

  it('utilise l’arrivée en attente quand le premier point est posé sur la carte', () => {
    store().setEndpoint('end', B);
    store().addPoint(A);
    expect(store().points).toEqual([A, B]);
    expect(store().pendingEnd).toBeNull();
  });

  it('remplace le départ ou l’arrivée sans toucher aux étapes', () => {
    for (const p of [A, B, C]) store().addPoint(p);
    store().setEndpoint('start', D);
    store().setEndpoint('end', A);
    expect(store().points).toEqual([D, B, A]);
  });

  it('retire le départ, l’arrivée ou l’arrivée en attente', () => {
    store().setEndpoint('end', B);
    store().clearEndpoint('end');
    expect(store().pendingEnd).toBeNull();

    for (const p of [A, B, C]) store().addPoint(p);
    store().clearEndpoint('end');
    expect(store().points).toEqual([A, B]);
    store().clearEndpoint('start');
    expect(store().points).toEqual([B]);
  });

  it('annule un changement de départ', () => {
    store().setEndpoint('start', A);
    store().setEndpoint('end', B);
    store().setEndpoint('start', C);
    expect(store().points).toEqual([C, B]);
    store().undo();
    expect(store().points).toEqual([A, B]);
  });

  it('efface aussi l’arrivée en attente', () => {
    store().setEndpoint('end', B);
    store().clear();
    expect(store().pendingEnd).toBeNull();
  });
});
