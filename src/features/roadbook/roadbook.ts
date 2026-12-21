import { analysisOfRoute } from '@/features/analysis/routeAnalysis';
import { DIFFICULTY_LABEL, RATING_LABEL, type Level } from '@/features/analysis/types';
import { adjustedRating } from '@/features/calibration/calibrationStore';
import { escapeXml } from '@/features/exchange/gpx';
import { isNotable } from '@/features/navigation/attention';
import { buildInstructions } from '@/features/navigation/instructions';
import { buildRoutePath, pathBearing } from '@/features/navigation/path';
import { POI_INFO, type PoiKind } from '@/features/poi/poi';
import { MARK_INFO, MARK_NEAR_M, type Mark, type MarkKind } from '@/features/marks/marks';
import { locateAll, locatePois } from '@/features/poi/poiPosition';
import { ACTIVITY_INFO } from '@/features/routes/activities';
import { SLOPE_BANDS, slopeRuns } from '@/features/routes/slope';
import type { Route } from '@/features/routes/types';
import { routeSplit, terrainShare } from '@/features/routing/path';
import type { SurfaceKind } from '@/features/routing/types';
import { formatDate, formatDistance, formatDuration, formatElevation } from '@/lib/format';
import { angleDiffDeg, cardinal } from '@/lib/geo';
import { tulipSvg, type RowKind, type StepKind } from './tulip';

export type { RowKind, StepKind } from './tulip';

import { SURFACE_LABEL } from '@/features/routing/surfaces';

export interface RoadbookRow {
  // Clé stable de la ligne (indication, passage ou point d'intérêt), sous laquelle son commentaire est enregistré.
  key: string;
  // Commentaire de l'utilisateur sur cette ligne.
  comment?: string;
  kind: RowKind;
  stepKind?: StepKind;
  // Distance cumulée depuis le départ, et depuis la ligne précédente.
  distanceM: number;
  partialM: number;
  text: string;
  detail?: string;
  surface?: SurfaceKind;
  eleM?: number;
  // Cap de la route après ce point (degrés) et écart signé avec le cap d'arrivée (positif = à droite).
  capDeg?: number;
  deltaDeg?: number;
  danger?: Level;
  poiKind?: PoiKind;
  markKind?: MarkKind;
  wp?: number;
}

export interface Roadbook {
  title: string;
  subtitle: string;
  // Notes de l'utilisateur sur le parcours.
  notes?: string;
  summary: { label: string; value: string }[];
  rows: RoadbookRow[];
  // Altitude le long du parcours, pour le graphique ; vide sans profil.
  profile: { distanceM: number; eleM: number }[];
  totalM: number;
  // Stations-service notées sur le parcours et plus long tronçon sans carburant (m) ; null sans station.
  fuel: { stations: number; longestGapM: number | null };
}

function eleAt(route: Route, distanceM: number): number | undefined {
  const profile = route.profile;
  if (!profile || profile.ele.length === 0 || profile.stepM <= 0) return undefined;
  const x = Math.min(profile.ele.length - 1, Math.max(0, distanceM / profile.stepM));
  const i = Math.floor(x);
  const next = Math.min(profile.ele.length - 1, i + 1);
  return profile.ele[i] + (profile.ele[next] - profile.ele[i]) * (x - i);
}

const MAX_PROFILE_POINTS = 200;
// Distance sur laquelle on mesure le cap avant et après un point.
const LOOK_M = 30;

// Plus long tronçon sans carburant, départ et arrivée compris.
export function longestFuelGapM(fuelAt: number[], totalM: number): number | null {
  if (fuelAt.length === 0) return null;
  const stops = [0, ...[...fuelAt].sort((a, b) => a - b), totalM];
  let gap = 0;
  for (let i = 1; i < stops.length; i++) gap = Math.max(gap, stops[i] - stops[i - 1]);
  return gap;
}

// Road book d'un parcours planifié : indications avec schéma et cap, passages à surveiller (danger 1 à 3), points d'intérêt et repères posés en roulant (à moins de MARK_NEAR_M du tracé), dans l'ordre du trajet.
export function buildRoadbook(route: Route, marks: Mark[] = []): Roadbook {
  const path = buildRoutePath(route);
  const surfaceAt = (d: number): SurfaceKind | undefined => [...path.surface].reverse().find(([start]) => start <= d)?.[1];

  let wp = 0;
  const rows: RoadbookRow[] = buildInstructions(path).map((i) => {
    const exit = pathBearing(path, i.distanceM, LOOK_M);
    const entry = pathBearing(path, Math.max(0, i.distanceM - LOOK_M), LOOK_M);
    return {
      key: i.id,
      kind: 'step',
      stepKind: i.kind,
      distanceM: i.distanceM,
      partialM: 0,
      text: i.text,
      surface: surfaceAt(i.distanceM),
      eleM: eleAt(route, i.distanceM),
      capDeg: i.kind === 'end' ? entry : exit,
      deltaDeg: i.kind === 'turn' ? angleDiffDeg(entry, exit) : undefined,
      wp: i.kind === 'via' ? ++wp : undefined,
    };
  });

  const analysis = analysisOfRoute(route);
  for (const event of analysis.events.filter(isNotable)) {
    rows.push({
      key: `att-${event.kind}-${Math.round(event.distanceM)}`,
      kind: 'attention',
      distanceM: event.distanceM,
      partialM: 0,
      text: event.label,
      danger: event.level,
      surface: surfaceAt(event.distanceM),
      eleM: eleAt(route, event.distanceM),
    });
  }

  const pois = locatePois(route);
  for (const poi of pois) {
    const detail = [POI_INFO[poi.kind].label, poi.offM >= 30 ? `à ${formatDistance(poi.offM)} du tracé` : '', poi.near, poi.note].filter(Boolean).join(' · ');
    rows.push({ key: `poi-${poi.id}`, kind: 'poi', distanceM: poi.alongM, partialM: 0, text: poi.name, detail, poiKind: poi.kind, eleM: eleAt(route, poi.alongM) });
  }

  for (const mark of locateAll(route, marks).filter((m) => m.offM <= MARK_NEAR_M)) {
    const time = new Date(mark.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    rows.push({
      key: `mark-${mark.id}`,
      kind: 'mark',
      distanceM: mark.alongM,
      partialM: 0,
      text: MARK_INFO[mark.kind].label,
      detail: [mark.note, `repère du ${time}`].filter(Boolean).join(' · '),
      markKind: mark.kind,
      eleM: eleAt(route, mark.alongM),
    });
  }

  const order: Record<RowKind, number> = { step: 0, attention: 1, poi: 2, mark: 2 };
  rows.sort((a, b) => a.distanceM - b.distanceM || order[a.kind] - order[b.kind]);
  rows.forEach((row, i) => {
    row.partialM = i === 0 ? 0 : row.distanceM - rows[i - 1].distanceM;
    const comment = route.rbNotes?.[row.key];
    if (comment) row.comment = comment;
  });

  const fuelPois = pois.filter((p) => p.kind === 'fuel');
  const longestGapM = longestFuelGapM(fuelPois.map((p) => p.alongM), path.totalM);
  const share = terrainShare(routeSplit(route));
  const { stats } = route;
  const summary = [
    { label: 'Distance', value: formatDistance(stats.distanceM) },
    { label: 'Dénivelé +', value: stats.ascentM === null ? '—' : formatElevation(stats.ascentM) },
    { label: 'Dénivelé −', value: stats.descentM === null ? '—' : formatElevation(stats.descentM) },
    { label: 'Durée estimée', value: formatDuration(stats.durationS) },
    ...(share !== null ? [{ label: 'Terrain', value: `${Math.round(share * 100)} %` }] : []),
    { label: 'Difficulté', value: RATING_LABEL[adjustedRating(analysis.rating, route.activity)] },
    { label: 'Niveau voulu', value: DIFFICULTY_LABEL[route.difficulty ?? 'medium'] },
    { label: 'Sans carburant', value: longestGapM === null ? 'non noté' : `max. ${formatDistance(longestGapM)}` },
  ];

  const step = Math.max(1, Math.ceil((route.profile?.ele.length ?? 0) / MAX_PROFILE_POINTS));
  const profile = (route.profile?.ele ?? [])
    .map((eleM, i) => ({ distanceM: i * (route.profile?.stepM ?? 0), eleM }))
    .filter((_, i, all) => i % step === 0 || i === all.length - 1);

  return {
    title: route.name,
    subtitle: `${ACTIVITY_INFO[route.activity].label} · créé le ${formatDate(route.createdAt)}`,
    notes: route.notes,
    summary,
    rows,
    profile,
    totalM: path.totalM,
    fuel: { stations: fuelPois.length, longestGapM },
  };
}

// Distances du road book en kilomètres, une décimale (centaine de mètres), comme sur un livre de bord.
export const kmLabel = (m: number): string => (m / 1000).toFixed(1).replace('.', ',');

function profileSvg(book: Roadbook): string {
  if (book.profile.length < 2 || book.totalM <= 0) return '';
  const W = 700;
  const H = 110;
  const lo = Math.min(...book.profile.map((p) => p.eleM));
  const hi = Math.max(...book.profile.map((p) => p.eleM));
  const span = Math.max(1, hi - lo);
  const pts = book.profile.map((p) => `${((p.distanceM / book.totalM) * W).toFixed(1)},${(H - 14 - ((p.eleM - lo) / span) * (H - 28)).toFixed(1)}`);
  const runs = slopeRuns(
    book.profile.map((p) => p.distanceM),
    book.profile.map((p) => p.eleM),
    Math.max(120, book.totalM / 80),
  );
  const colored = runs
    .map((run) => {
      const part = pts.slice(run.from, run.to + 1);
      const color = SLOPE_BANDS[run.band].color;
      const first = part[0].split(',')[0];
      const last = part[part.length - 1].split(',')[0];
      return `<polygon points="${first},${H} ${part.join(' ')} ${last},${H}" fill="${color}" fill-opacity=".45"/><polyline points="${part.join(' ')}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`;
    })
    .join('');
  return (
    `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Profil d'altitude" class="profile">` +
    colored +
    `<text x="4" y="12" font-size="11" font-family="monospace">${Math.round(hi)} m</text><text x="4" y="${H - 3}" font-size="11" font-family="monospace">${Math.round(lo)} m</text>` +
    `<text x="${W - 4}" y="${H - 3}" font-size="11" font-family="monospace" text-anchor="end">${kmLabel(book.totalM)} km</text></svg>`
  );
}

const rowClass = (row: RoadbookRow): string => (row.kind === 'step' ? (row.stepKind === 'turn' ? 'step' : `step ${row.stepKind}`) : row.kind);

function rowHtml(row: RoadbookRow, index: number): string {
  const cap = row.capDeg === undefined ? '' : `${Math.round(row.capDeg)}°<small>${cardinal(row.capDeg)}</small>`;
  const surface = row.surface ? `<span class="chip">${SURFACE_LABEL[row.surface]}</span>` : '';
  const alt = row.eleM === undefined ? '' : `<span class="alt">${Math.round(row.eleM)} m</span>`;
  const detail = row.detail ? `<div class="detail">${escapeXml(row.detail)}</div>` : '';
  const comment = row.comment ? `<div class="comment">✎ ${escapeXml(row.comment)}</div>` : '';
  return (
    `<tr id="r${index}" data-d="${Math.round(row.distanceM)}" class="${rowClass(row)}">` +
    `<td class="km"><b>${kmLabel(row.distanceM)}</b><small>+${kmLabel(row.partialM)}</small></td>` +
    `<td class="tulip">${tulipSvg(row)}</td>` +
    `<td class="cap">${cap}</td>` +
    `<td class="note"><div class="text">${escapeXml(row.text)}</div>${detail}${comment}<div class="meta">${surface}${alt}</div></td></tr>`
  );
}

// Corps d'un road book façon rallye moto : bandeau, synthèse, profil, puis une ligne par point (km, tulipe, cap, notes).
export function roadbookBody(book: Roadbook, heading = 'h1'): string {
  const summary = book.summary.map((s) => `<div><b>${escapeXml(s.value)}</b><span>${escapeXml(s.label)}</span></div>`).join('');
  return (
    `<header class="band"><${heading}>${escapeXml(book.title)}</${heading}><div class="sub">${escapeXml(book.subtitle)}</div></header>` +
    `<div class="summary">${summary}</div>${profileSvg(book)}` +
    (book.notes ? `<div class="notes">${escapeXml(book.notes)}</div>` : '') +
    `<table class="rb"><thead><tr><th>Km</th><th>Schéma</th><th>Cap</th><th>Notes</th></tr></thead><tbody>${book.rows.map(rowHtml).join('')}</tbody></table>`
  );
}

// Document HTML autonome (mise en page pour l'impression) : à imprimer ou enregistrer en PDF depuis le navigateur.
// dark : version sombre pour la lecture de nuit dans l'application.
export function documentHtml(title: string, body: string, dark = false): string {
  return `<!doctype html>
<html lang="fr"${dark ? ' class="dark"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeXml(title)}</title>
<style>
*{box-sizing:border-box}
html.dark{background:#fff;filter:invert(1) hue-rotate(180deg)}
body{font:15px/1.25 "Arial Narrow",Arial,sans-serif;color:#111;margin:0;background:#fff}
.band{background:#111;color:#fff;padding:10px 14px}.band h1,.band h2{margin:0;font-size:22px;letter-spacing:.02em;text-transform:uppercase}.sub{color:#d4d4d4;font-size:13px}
.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:0;border-bottom:3px solid #111}
.summary div{padding:6px 10px;border-right:1px solid #111}.summary b{display:block;font:800 16px "Courier New",monospace}.summary span{font-size:11px;text-transform:uppercase;color:#444}
.profile{display:block;width:100%;height:auto;border-bottom:3px solid #111}
table.rb{width:100%;border-collapse:collapse}
.rb th{background:#111;color:#fff;font-size:11px;text-transform:uppercase;padding:4px 6px;text-align:center;position:sticky;top:0}
.rb td{border-bottom:3px solid #111;padding:4px 6px;vertical-align:middle}
.km{width:62px;text-align:right;white-space:nowrap;border-right:2px solid #111}.km b{display:block;font:900 20px/1 "Courier New",monospace}.km small{font:700 12px "Courier New",monospace;color:#555}
.tulip{width:68px;text-align:center;padding:2px}.tulip svg{display:block;margin:0 auto}
.cap{width:50px;text-align:center;font:900 16px "Courier New",monospace;border-left:2px solid #111}.cap small{display:block;font:700 11px "Courier New",monospace;color:#555}
.note .text{font-weight:800;font-size:16px;text-transform:uppercase}.detail{font-size:12px;color:#333;margin-top:2px}
.meta{margin-top:3px}.comment{margin-top:3px;font:italic 700 14px Arial,sans-serif;color:#1d4ed8}.notes{white-space:pre-wrap;padding:8px 14px;border-bottom:3px solid #111;font-size:13px}.chip{display:inline-block;border:2px solid #111;border-radius:4px;padding:0 5px;font:800 11px "Courier New",monospace;text-transform:uppercase;margin-right:6px}.alt{font:700 12px "Courier New",monospace;color:#444}
tr.attention td{background:#fef08a}tr.attention .text{color:#b91c1c}
tr.poi td{background:#bae6fd}
tr.mark td{background:#fed7aa}
tr.start td,tr.end td{background:#e5e5e5}
tr.now td{background:#fecdd3;box-shadow:inset 0 4px 0 #e11d48,inset 0 -4px 0 #e11d48}
tr.done td{opacity:.35}
.chapter{break-before:page}.chapter:first-of-type{break-before:auto}
.note-end{margin:10px 14px;font-size:11px;color:#555}
@media print{@page{margin:8mm}tr{break-inside:avoid}.rb th{position:static}}
</style></head><body>
${body}
<p class="note-end">Groad · données OpenStreetMap indicatives : respectez la signalisation et la réglementation locale.</p>
</body></html>`;
}

export const roadbookHtml = (book: Roadbook, dark = false): string =>
  documentHtml(`Road book — ${book.title}`, roadbookBody(book), dark);
