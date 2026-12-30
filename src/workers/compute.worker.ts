import { parseGeoFile } from '@/features/exchange/geoFiles';
import { computeLocalRoute } from '@/features/navigation/localCompute';
import type { ComputeRequest } from '@/lib/compute';

addEventListener('message', (event: MessageEvent<ComputeRequest & { id: number }>) => {
  const { id, ...request } = event.data;
  try {
    const result = request.kind === 'geo' ? parseGeoFile(request.text) : computeLocalRoute(request.ways, request.activity, request.from, request.to, request.avoid);
    postMessage({ id, ok: true, result });
  } catch (error) {
    const known = error instanceof Error;
    postMessage({ id, ok: false, name: known ? error.name : 'Error', message: known ? error.message : 'Calcul impossible.' });
  }
});
