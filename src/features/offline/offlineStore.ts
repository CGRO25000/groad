import { create } from 'zustand';
import { useToastStore } from '@/components/toastStore';
import type { LngLat } from '@/lib/geo';
import { downloadTiles, evictArea, fetchVectorTemplate, freeStorageBytes, type Progress } from './download';
import { MAX_TILES, planCorridor, planZone } from './plan';
import type { OfflineArea, OfflineSummary } from './types';

const loadDb = () => import('@/db/db');

interface Job {
  ownerId: string;
  phase: 'planning' | 'downloading';
  progress: Progress | null;
}

interface Owner {
  kind: 'route' | 'track' | 'zone';
  id: string;
  name: string;
  line: LngLat[];
  relief: boolean;
  // Zone : centre et rayon (m) ; le tracé est alors réduit au centre.
  radiusM?: number;
}

interface OfflineState {
  // Zones téléchargées, par identifiant du parcours ou de la trace.
  areas: Record<string, OfflineSummary>;
  loaded: boolean;
  job: Job | null;
  error: string | null;
  load: () => Promise<void>;
  download: (owner: Owner) => Promise<void>;
  cancel: () => void;
  remove: (ownerId: string) => Promise<void>;
}

const summary = ({ urls: _urls, ...rest }: OfflineArea): OfflineSummary => rest;

let controller: AbortController | null = null;

export const useOfflineStore = create<OfflineState>()((set, get) => ({
  areas: {},
  loaded: false,
  job: null,
  error: null,

  load: async () => {
    try {
      const { db } = await loadDb();
      const rows = await db.offlineAreas.toArray();
      set({ areas: Object.fromEntries(rows.map((r) => [r.ownerId, summary(r)])), loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  download: async (owner) => {
    if (get().job) return;
    const abort = new AbortController();
    controller = abort;
    set({ job: { ownerId: owner.id, phase: 'planning', progress: null }, error: null });
    try {
      const template = await fetchVectorTemplate(abort.signal);
      const plan = owner.kind === 'zone' && owner.radiusM ? planZone(owner.line[0]!, owner.radiusM, template, owner.relief) : planCorridor(owner.line, template, owner.relief);
      if (plan.tooLarge) {
        throw new Error(`Parcours trop étendu pour un seul téléchargement (plus de ${MAX_TILES} tuiles) : découpez-le en plusieurs parcours.`);
      }
      const free = await freeStorageBytes();
      if (free !== null && free < plan.estimateBytes * 1.3) {
        throw new Error("Espace de stockage insuffisant sur l'appareil pour cette carte.");
      }
      void navigator.storage?.persist?.().catch(() => {});

      set({ job: { ownerId: owner.id, phase: 'downloading', progress: { done: 0, total: plan.jobs.length, bytes: 0, failed: 0 } } });
      const result = await downloadTiles(plan.jobs, abort.signal, (progress) =>
        set({ job: { ownerId: owner.id, phase: 'downloading', progress } }),
      );

      const area: OfflineArea = {
        id: `${owner.kind}:${owner.id}`,
        ownerId: owner.id,
        name: owner.name,
        urls: result.keys,
        tiles: result.keys.length,
        bytes: result.bytes,
        missing: result.failed,
        ...(owner.kind === 'zone' ? { center: owner.line[0], radiusM: owner.radiusM } : {}),
        at: Date.now(),
      };
      const { db } = await loadDb();
      const previous = await db.offlineAreas.get(area.id);
      await db.offlineAreas.put(area);
      if (previous) {
        const others = (await db.offlineAreas.toArray()).filter((a) => a.id !== area.id);
        await evictArea(previous, [area, ...others]);
      }
      set((s) => ({ areas: { ...s.areas, [owner.id]: summary(area) } }));
      useToastStore.getState().push({
        kind: result.failed > 0 ? 'info' : 'success',
        message:
          result.failed > 0
            ? `Carte téléchargée, mais ${result.failed} tuiles manquent : relancez le téléchargement.`
            : `Carte de « ${owner.name} » disponible hors ligne.`,
      });
    } catch (error) {
      if (!abort.signal.aborted) {
        const quota = (error as { name?: string } | null)?.name === 'QuotaExceededError';
        set({
          error: quota
            ? "Espace de stockage insuffisant sur l'appareil pour cette carte."
            : error instanceof Error && error.message !== 'Hors ligne'
              ? error.message
              : 'Téléchargement impossible : connexion Internet requise.',
        });
      }
    } finally {
      controller = null;
      set({ job: null });
    }
  },

  cancel: () => controller?.abort(),

  remove: async (ownerId) => {
    try {
      const { db } = await loadDb();
      const rows = await db.offlineAreas.where('ownerId').equals(ownerId).toArray();
      if (rows.length === 0) return;
      const all = await db.offlineAreas.toArray();
      for (const area of rows) {
        await evictArea(area, all.filter((a) => a.id !== area.id));
        await db.offlineAreas.delete(area.id);
      }
      set((s) => {
        const areas = { ...s.areas };
        delete areas[ownerId];
        return { areas };
      });
    } catch {
      useToastStore.getState().push({ kind: 'error', message: 'Impossible de supprimer la carte téléchargée.' });
    }
  },
}));
