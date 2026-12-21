import { FILE_FORMAT, FILE_VERSION, ImportError, MAX_FILE_BYTES, isObject, parseRoute } from '@/features/exchange/groadFile';
import type { Route } from '@/features/routes/types';
import { sanitizeTrip, shareableTrip } from './sanitize';
import type { StageInfo, Trip } from './types';

const MAX_ROUTES = 60;

// Un voyage et les parcours de ses étapes, prêts à être ajoutés à l'appareil.
export interface TripBundle {
  trip: Trip;
  routes: Route[];
}

// Fichier Groad d'un voyage : réglages, notes, hébergements, préparatifs et tous les parcours des étapes (pas la progression ni les traces).
export function tripToFile(trip: Trip, routes: Route[], now = Date.now()): string {
  const byId = new Map(routes.map((r) => [r.id, r]));
  const stages = trip.stageIds.flatMap((id) => {
    const route = byId.get(id);
    return route ? [route] : [];
  });
  return JSON.stringify({ format: FILE_FORMAT, version: FILE_VERSION, kind: 'trip', exportedAt: now, trip: shareableTrip(trip), routes: stages });
}

// Relit un fichier de voyage : tout est contrôlé, les identifiants sont renouvelés (un même fichier peut être importé deux fois).
export function parseTripFile(content: string, newId: () => string, now = Date.now()): TripBundle {
  if (content.length > MAX_FILE_BYTES) throw new ImportError('Fichier trop volumineux.');
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new ImportError("Ce fichier n'est pas un voyage Groad.");
  }
  if (!isObject(json) || json.format !== FILE_FORMAT || json.kind !== 'trip') throw new ImportError("Ce fichier n'est pas un voyage Groad.");
  if (json.version !== FILE_VERSION) throw new ImportError('Version de fichier non prise en charge : mettez l’application à jour.');
  if (!Array.isArray(json.routes) || json.routes.length === 0 || json.routes.length > MAX_ROUTES) throw new ImportError('Ce voyage ne contient aucune étape lisible.');

  const idMap = new Map<string, string>();
  const routes: Route[] = [];
  for (const raw of json.routes) {
    const oldId = isObject(raw) && typeof raw.id === 'string' ? raw.id : null;
    const route = parseRoute(raw, newId, now);
    routes.push(route);
    if (oldId) idMap.set(oldId, route.id);
  }

  const parsed = sanitizeTrip(isObject(json.trip) ? { ...json.trip, id: 'imported' } : null);
  if (!parsed) throw new ImportError('Réglages du voyage illisibles.');
  const stageIds = parsed.stageIds.flatMap((id) => {
    const mapped = idMap.get(id);
    return mapped ? [mapped] : [];
  });
  if (stageIds.length === 0) throw new ImportError('Ce voyage ne contient aucune étape lisible.');

  const stageInfo: Record<string, StageInfo> = {};
  for (const [id, info] of Object.entries(parsed.stageInfo ?? {})) {
    const mapped = idMap.get(id);
    if (mapped) stageInfo[mapped] = info;
  }
  const trip = shareableTrip({ ...parsed, id: newId(), stageIds, stageInfo, createdAt: now, updatedAt: now });
  const used = new Set(stageIds);
  return { trip, routes: routes.filter((r) => used.has(r.id)) };
}
