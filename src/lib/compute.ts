import type { ParsedGeoFile } from '@/features/exchange/geoFiles';
import type { RawWay, LocalRoute } from '@/features/navigation/localRouter';
import type { Activity } from '@/features/routes/types';
import type { Avoid } from '@/features/routing/avoid';
import type { LngLat } from './geo';

// Calculs lourds (lecture d'un gros GPX, routage local) exécutés dans un Web Worker pour ne pas figer l'interface ;
// sans Worker (tests, navigateur ancien), le calcul se fait sur place.
export type ComputeRequest =
  | { kind: 'geo'; text: string }
  | { kind: 'route'; ways: RawWay[]; activity: Activity; from: LngLat; to: LngLat; avoid?: Avoid };

export interface ComputeResult {
  geo: ParsedGeoFile;
  route: LocalRoute;
}

type Reply = { id: number; ok: true; result: unknown } | { id: number; ok: false; name: string; message: string };

class WorkerUnavailable extends Error {}

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

function dropWorker(error: Error): void {
  worker?.terminate();
  worker = null;
  for (const entry of pending.values()) entry.reject(error);
  pending.clear();
}

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    const created = new Worker(new URL('../workers/compute.worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = (event: MessageEvent<Reply>) => {
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id);
      if (event.data.ok) entry.resolve(event.data.result);
      else entry.reject(Object.assign(new Error(event.data.message), { name: event.data.name }));
    };
    created.onerror = () => dropWorker(new WorkerUnavailable());
    worker = created;
    return created;
  } catch {
    return null;
  }
}

export async function runCompute<K extends ComputeRequest['kind']>(
  request: Extract<ComputeRequest, { kind: K }>,
  fallback: () => ComputeResult[K] | Promise<ComputeResult[K]>,
): Promise<ComputeResult[K]> {
  const w = getWorker();
  if (!w) return fallback();
  const id = nextId++;
  try {
    return await new Promise<ComputeResult[K]>((resolve, reject) => {
      pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      w.postMessage({ id, ...request });
    });
  } catch (error) {
    if (error instanceof WorkerUnavailable) return fallback();
    throw error;
  }
}
