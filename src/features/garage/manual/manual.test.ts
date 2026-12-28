import { describe, expect, it } from 'vitest';
import { PART_IDS, PART_LABEL, hasInterval } from './types';
import { fe350Manual } from './fe350';
import { genericManual } from './generic';
import { bodyOf, followedItem, itemFromTask, itemsToFollow, manualFor } from './index';
import { searchTasks } from './search';
import { MAX_MAINTENANCE_ITEMS, maintenanceStatus, sanitizeMaintenance } from '@/features/stats/maintenance';
import type { BodyKind } from '../catalog';

const NOW = Date.UTC(2026, 5, 15);
const KINDS: BodyKind[] = ['enduro', 'trail', 'route', 'quad', 'quadsport', 'suv', 'pickup', 'car', 'van', 'vtt'];

describe('manuels', () => {
  it('prend le manuel du Husqvarna FE 350, orthographe et casse libres', () => {
    expect(manualFor({ activity: 'moto', make: 'husqvarna', model: 'fe350' })?.id).toBe('husqvarna-fe-350');
    expect(manualFor({ activity: 'moto', make: 'Husqvarna', model: 'FE 350', year: 2022 })?.generic).toBe(false);
  });

  it('retombe sur le manuel générique du gabarit, ou aucun pour la randonnée', () => {
    expect(manualFor({ activity: 'moto', make: 'Yamaha', model: 'MT-07' })?.id).toBe('generic-route');
    expect(manualFor({ activity: '4x4', make: 'Suzuki', model: 'Jimny' })?.id).toBe('generic-suv');
    expect(manualFor({ activity: 'vtt', make: '', model: '' })?.id).toBe('generic-vtt');
    expect(manualFor({ activity: 'rando', make: '', model: '' })).toBeNull();
    expect(bodyOf({ activity: 'moto', make: 'Husqvarna', model: 'FE 350' })).toBe('enduro');
  });

  it('FE 350 : les intervalles dépendent de l’année modèle', () => {
    const old = fe350Manual(2022);
    const recent = fe350Manual(2024);
    const task = (m: typeof old, id: string) => m.tasks.find((t) => t.id === id)!;
    expect(task(old, 'fe350-oil')).toMatchObject({ intervalHours: 15, intervalKm: 750, source: 'constructeur' });
    expect(task(recent, 'fe350-oil')).toMatchObject({ intervalHours: 15, intervalKm: 1000 });
    expect(task(old, 'fe350-valves')).toMatchObject({ intervalHours: 30, intervalKm: 1500 });
    expect(task(recent, 'fe350-valves')).toMatchObject({ intervalHours: 45, intervalKm: 3000 });
    expect(task(recent, 'fe350-brake-fluid')).toMatchObject({ intervalMonths: 24, intervalHours: 90, source: 'constructeur' });
    expect(task(old, 'fe350-brake-fluid')).toMatchObject({ intervalMonths: 12, source: 'indicatif' });
    // Année inconnue : on garde les intervalles prudents.
    expect(task(fe350Manual(), 'fe350-valves').intervalHours).toBe(30);
    expect(fe350Manual().intro).toMatch(/Année modèle non renseignée/);
  });

  it('FE 350 : fiche technique et sources citées', () => {
    const manual = fe350Manual(2023);
    expect(manual.specs.map((s) => s.label)).toEqual(expect.arrayContaining(['Pneus', 'Liquide de frein', 'Chaîne']));
    expect(manual.sources.some((s) => s.url?.startsWith('https://'))).toBe(true);
  });

  it.each([...KINDS.map((kind) => [`générique ${kind}`, genericManual(kind)] as const), ['FE 350', fe350Manual(2023)] as const])('%s : tâches complètes et utilisables comme rappels', (_name, manual) => {
    const ids = new Set<string>();
    expect(manual.tasks.length).toBeGreaterThanOrEqual(8);
    for (const task of manual.tasks) {
      expect(ids.has(task.id)).toBe(false);
      ids.add(task.id);
      expect(task.id).toMatch(/^[\w-]{1,80}$/);
      expect(task.name.length).toBeGreaterThan(2);
      expect(task.name.length).toBeLessThanOrEqual(60);
      expect(PART_IDS).toContain(task.part);
      expect(task.steps.length).toBeGreaterThanOrEqual(2);
      expect(task.summary.length).toBeGreaterThan(10);
      expect(task.keywords.length).toBeGreaterThan(0);
      expect(hasInterval(task)).toBe(true);
      for (const interval of [task.intervalKm, task.intervalHours, task.intervalMonths]) if (interval !== undefined) expect(interval).toBeGreaterThan(0);
    }
    expect(manual.tasks.length).toBeLessThanOrEqual(MAX_MAINTENANCE_ITEMS);
    expect(Object.keys(PART_LABEL).sort()).toEqual([...PART_IDS].sort());
  });
});

describe('rappels depuis un manuel', () => {
  const manual = fe350Manual(2023);
  let n = 0;
  const newId = () => `id-${++n}`;

  it('crée un rappel par tâche avec fréquence, lié à sa tâche', () => {
    const items = itemsToFollow(manual, undefined, NOW, newId);
    expect(items.length).toBe(manual.tasks.length);
    expect(sanitizeMaintenance(items)).toHaveLength(items.length);
    const oil = items.find((i) => i.taskId === 'fe350-oil')!;
    expect(oil).toMatchObject({ name: 'Vidange moteur, filtre à huile et crépines', intervalHours: 15, intervalKm: 750, doneAt: NOW });
  });

  it('ne suit pas deux fois la même tâche et respecte la limite de rappels', () => {
    const first = itemsToFollow(manual, undefined, NOW, newId).slice(0, 3);
    const rest = itemsToFollow(manual, first, NOW, newId);
    expect(rest.length).toBe(manual.tasks.length - 3);
    expect(rest.some((i) => first.some((f) => f.taskId === i.taskId))).toBe(false);
    const full = Array.from({ length: MAX_MAINTENANCE_ITEMS - 1 }, (_, i) => ({ id: `x${i}`, name: 'x', intervalKm: 1, doneAt: 0 }));
    expect(itemsToFollow(manual, full, NOW, newId)).toHaveLength(1);
    expect(followedItem(first, manual.tasks[0])?.taskId).toBe(manual.tasks[0].id);
    expect(followedItem(undefined, manual.tasks[0])).toBeUndefined();
  });

  it('suit les heures de sortie du FE 350 jusqu’à l’échéance', () => {
    const oil = itemFromTask(manual.tasks.find((t) => t.id === 'fe350-oil')!, 'o', NOW);
    expect(maintenanceStatus(oil, 0, NOW, 5).state).toBe('ok');
    expect(maintenanceStatus(oil, 0, NOW, 14).state).toBe('soon');
    expect(maintenanceStatus(oil, 0, NOW, 16).state).toBe('overdue');
    expect(maintenanceStatus(oil, 800, NOW, 2).state).toBe('overdue');
  });
});

describe('recherche dans le manuel', () => {
  const manual = fe350Manual(2023);
  const top = (query: string) => searchTasks(manual, query)[0]?.task.id;

  it('retrouve une tâche par son nom, un synonyme ou une faute de frappe', () => {
    expect(top('vidange')).toBe('fe350-oil');
    expect(top('vidnage')).toBe('fe350-oil');
    expect(top('huile moteur')).toBe('fe350-oil');
    expect(top('filtre a air')).toBe('fe350-air-filter');
    expect(top('soupapes')).toBe('fe350-valves');
    expect(top('liquide de frein')).toBe('fe350-brake-fluid');
    expect(top('antigel')).toBe('fe350-coolant');
  });

  it('comprend une question en langage courant', () => {
    expect(top('quand changer la chaine ?')).toBe('fe350-chain');
    expect(top('comment nettoyer le filtre')).toBe('fe350-air-filter');
    expect(top('pression des pneus')).toBe('fe350-wheels');
  });

  it('cherche aussi dans les instructions', () => {
    const hits = searchTasks(manual, 'cales d’épaisseur').map((h) => h.task.id);
    expect(hits[0]).toBe('fe350-valves');
  });

  it('ne renvoie rien pour une saisie vide ou sans rapport', () => {
    expect(searchTasks(manual, '')).toEqual([]);
    expect(searchTasks(manual, 'le la de')).toEqual([]);
    expect(searchTasks(manual, 'zzzzqqq')).toEqual([]);
  });
});
