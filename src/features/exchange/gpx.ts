import { POI_INFO } from '@/features/poi/poi';
import { densify } from '@/features/routes/geometry';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import type { Route } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import type { Track } from '@/features/recording/types';
import { DIFFICULTY_LABEL } from '@/features/analysis/types';

const ESCAPES: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' };

export const escapeXml = (text: string): string =>
  text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[<>&"']/g, (c) => ESCAPES[c]);

const deg = (v: number) => v.toFixed(6);

function point(tag: string, lng: number, lat: number, children = ''): string {
  return `<${tag} lat="${deg(lat)}" lon="${deg(lng)}">${children}</${tag}>`;
}

const node = (tag: string, value: string | undefined) => (value ? `<${tag}>${escapeXml(value)}</${tag}>` : '');

function gpxDocument(name: string, description: string, time: number, body: string): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Groad" xmlns="http://www.topografix.com/GPX/1/1">',
    `<metadata>${node('name', name)}${node('desc', description)}<time>${new Date(time).toISOString()}</time></metadata>`,
    body,
    '</gpx>',
    '',
  ].join('\n');
}

// Tracé, départ, arrivée et points d'intérêt d'un parcours planifié, sous forme d'éléments GPX.
function routeParts(route: Route, trackName = route.name): { waypoints: string[]; track: string } {
  const path = routePath(route);
  const dense = route.profile && route.profile.ele.length >= 2 ? densify(path, route.profile.stepM) : null;
  const n = dense && route.profile ? Math.min(dense.coords.length, route.profile.ele.length) : 0;
  const pts = dense && route.profile
    ? dense.coords.slice(0, n).map(([lng, lat], i) => point('trkpt', lng, lat, `<ele>${route.profile!.ele[i].toFixed(1)}</ele>`))
    : path.map(([lng, lat]) => point('trkpt', lng, lat));

  const first = path[0];
  const last = path[path.length - 1];
  const waypoints = [
    ...(first ? [point('wpt', first[0], first[1], node('name', 'Départ'))] : []),
    ...(last && path.length > 1 ? [point('wpt', last[0], last[1], node('name', 'Arrivée'))] : []),
    ...(route.pois ?? []).map((poi) =>
      point(
        'wpt',
        poi.lngLat[0],
        poi.lngLat[1],
        node('name', poi.name) + node('desc', [POI_INFO[poi.kind].label, poi.note, poi.near].filter(Boolean).join(' · ')),
      ),
    ),
  ];
  const track = `<trk>${node('name', trackName)}${node('type', route.activity)}<trkseg>${pts.join('')}</trkseg></trk>`;
  return { waypoints, track };
}

// Parcours planifié : tracé calculé (avec altitudes du profil quand elles existent), départ, arrivée et points d'intérêt.
export function routeToGpx(route: Route): string {
  const { waypoints, track } = routeParts(route);
  const description = `${ACTIVITY_INFO[route.activity].label} · niveau voulu : ${DIFFICULTY_LABEL[route.difficulty ?? 'medium']}`;
  return gpxDocument(route.name, description, route.updatedAt, [...waypoints, track].join('\n'));
}

// Voyage : un tracé par étape, dans l'ordre, et les points de toutes les étapes.
export function tripToGpx(name: string, stages: Route[], now = Date.now()): string {
  const parts = stages.map((route, i) => routeParts(route, `${i + 1}. ${route.name}`));
  const body = [...parts.flatMap((p) => p.waypoints), ...parts.map((p) => p.track)].join('\n');
  return gpxDocument(name, `${stages.length} étape${stages.length > 1 ? 's' : ''}`, now, body);
}

// Trace enregistrée : un segment par tronçon continu, avec altitude GPS et heure de chaque point.
export function trackToGpx(track: Track): string {
  const cuts = new Set(track.breaks);
  const segments: string[][] = [];
  let current: string[] = [];
  track.points.forEach(([lng, lat, ele, t], i) => {
    if (cuts.has(i) && current.length > 0) {
      segments.push(current);
      current = [];
    }
    const children = (ele === null ? '' : `<ele>${ele.toFixed(1)}</ele>`) + `<time>${new Date(t).toISOString()}</time>`;
    current.push(point('trkpt', lng, lat, children));
  });
  if (current.length > 0) segments.push(current);

  const body = `<trk>${node('name', track.name)}${node('type', track.activity)}${segments
    .map((s) => `<trkseg>${s.join('')}</trkseg>`)
    .join('')}</trk>`;
  return gpxDocument(track.name, `${ACTIVITY_INFO[track.activity].label} · trace enregistrée`, track.startedAt, body);
}

// Nom de fichier sûr, sans accents ni caractères réservés.
export function fileSlug(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60);
  return slug || 'parcours';
}
