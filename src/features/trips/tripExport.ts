import { RATING_LABEL } from '@/features/analysis/types';
import { escapeXml, fileSlug, tripToGpx } from '@/features/exchange/gpx';
import type { ExportFile } from '@/features/exchange/exchangeActions';
import { buildRoadbook, documentHtml, roadbookBody } from '@/features/roadbook/roadbook';
import type { Mark } from '@/features/marks/marks';
import { formatDistance, formatDuration } from '@/lib/format';
import type { TripPlan } from './plan';
import { clock } from './plan';
import type { Trip } from './types';

const dayLabel = (date: Date | null) =>
  date ? date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) : '';

export { dayLabel };

// Road book du voyage : vue d'ensemble, puis le road book de chaque étape sur sa propre page.
export function tripRoadbook(trip: Trip, plan: TripPlan, marks: Mark[] = []): ExportFile {
  const stages = plan.stages.filter((s) => s.route);
  const lodged = stages.some((s) => s.info.lodging);
  const stay = (s: (typeof stages)[number]) => {
    const l = s.info.lodging;
    return l ? [l.name, l.address, l.phone, l.ref ? `réf. ${l.ref}` : ''].filter((x): x is string => !!x).map(escapeXml).join(' · ') : '';
  };
  const overview = stages
    .map(
      (s) =>
        `<tr><td class="num">${s.day}</td><td>${escapeXml(dayLabel(s.date))}</td><td>${escapeXml(s.route!.name)}</td>` +
        `<td class="num">${formatDistance(s.distanceM)}</td><td class="num">${formatDuration(s.durationS)}</td><td>${s.departure && s.arrival ? `${clock(s.departure)} → ${clock(s.arrival)}` : ''}</td><td>${s.rating ? RATING_LABEL[s.rating] : ''}</td>${lodged ? `<td>${stay(s)}</td>` : ''}</tr>`,
    )
    .join('');

  const head =
    `<h1>${escapeXml(trip.name)}</h1><div class="sub">${stages.length} étape${stages.length > 1 ? 's' : ''} · ${formatDistance(plan.distanceM)} · ≈ ${formatDuration(plan.durationS)}</div>` +
    `<table><thead><tr><th class="num">Jour</th><th>Date</th><th>Étape</th><th class="num">Distance</th><th class="num">Durée</th><th>Horaires</th><th>Difficulté</th>${lodged ? '<th>Hébergement</th>' : ''}</tr></thead><tbody>${overview}</tbody></table>` +
    (trip.description ? `<p>${escapeXml(trip.description)}</p>` : '');

  const chapters = stages
    .map((s) => {
      const book = buildRoadbook(s.route!, marks);
      const note = s.info.note ? `<p>${escapeXml(s.info.note)}</p>` : '';
      return `<div class="chapter">${roadbookBody({ ...book, title: `Jour ${s.day} — ${book.title}` }, 'h2')}${note}</div>`;
    })
    .join('');

  return { name: `roadbook-${fileSlug(trip.name)}.html`, mime: 'text/html', content: documentHtml(`Road book — ${trip.name}`, head + chapters) };
}

export function tripGpx(trip: Trip, plan: TripPlan): ExportFile {
  const routes = plan.stages.flatMap((s) => (s.route ? [s.route] : []));
  return { name: `${fileSlug(trip.name)}.gpx`, mime: 'application/gpx+xml', content: tripToGpx(trip.name, routes) };
}
