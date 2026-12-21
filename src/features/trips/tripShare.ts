import type { ExportFile } from '@/features/exchange/exchangeActions';
import { fileSlug } from '@/features/exchange/gpx';
import { formatDistance, formatDuration, formatElevation } from '@/lib/format';
import { formatMoney } from './money';
import { clock, dayOf, type TripPlan } from './plan';
import { interestPois, interestText } from './stagePois';
import type { TripSummary } from './tripStats';
import type { Trip } from './types';

const longDate = (date: Date) => date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = (date: Date) => date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// Résumé du voyage en texte simple, à coller dans un message : dates, étapes, horaires, hébergements et notes.
export function tripSummaryText(trip: Trip, plan: TripPlan, summary: TripSummary): string {
  const stages = plan.stages.filter((s) => s.route);
  const first = dayOf(trip.startDate, 0);
  const head = [
    first && plan.endDate ? (plan.calendarDays > 1 ? `Du ${shortDate(first)} au ${shortDate(plan.endDate)}` : shortDate(first)) : null,
    `${stages.length} étape${stages.length > 1 ? 's' : ''}`,
    formatDistance(plan.distanceM),
    plan.ascentM !== null ? `+${formatElevation(plan.ascentM)}` : null,
    `≈ ${formatDuration(plan.durationS)} de conduite`,
  ].filter(Boolean);

  const lines: string[] = [trip.name, head.join(' · ')];
  if (trip.description) lines.push('', trip.description);
  lines.push('');
  for (const stage of stages) {
    lines.push(`Jour ${stage.day}${stage.date ? ` (${longDate(stage.date)})` : ''} : ${stage.route!.name}`);
    const timing = stage.departure && stage.arrival ? ` · départ ${clock(stage.departure)}, arrivée vers ${clock(stage.arrival)}` : '';
    lines.push(`  ${formatDistance(stage.distanceM)} · ≈ ${formatDuration(stage.durationS)}${stage.ascentM !== null ? ` · +${formatElevation(stage.ascentM)}` : ''}${timing}`);
    const stay = stage.info.lodging;
    if (stay) lines.push(`  Nuit : ${[stay.name, stay.address, stay.phone, stay.ref ? `réf. ${stay.ref}` : null].filter(Boolean).join(' · ')}`);
    if (stage.info.note) lines.push(`  Note : ${stage.info.note}`);
    const interest = interestPois(stage.route!);
    if (interest.length > 0) lines.push(`  Points d’intérêt : ${interestText(interest)}`);
    if (stage.info.restAfter) lines.push(`  Puis ${stage.info.restAfter} jour${stage.info.restAfter > 1 ? 's' : ''} de repos`);
  }
  if (summary.budget.total > 0) {
    lines.push('', `Budget estimé : ${formatMoney(summary.budget.total, summary.budget.currency)}${summary.budget.perRider ? ` (${formatMoney(summary.budget.perRider, summary.budget.currency)} par personne)` : ''}`);
  }
  return lines.join('\n');
}

const escapeIcs = (text: string): string => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDay = (date: Date): string => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
const icsStamp = (ms: number): string => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// Lignes de plus de 75 octets coupées comme l'exige le format.
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 73) {
      out += '\r\n ';
      bytes = 1;
    }
    out += char;
    bytes += size;
  }
  return out;
}

// Agenda du voyage (fichier .ics) : un événement sur la journée entière par étape et par jour de repos. Nécessite une date de départ.
export function tripIcs(trip: Trip, plan: TripPlan, now = Date.now()): ExportFile | null {
  if (!trip.startDate) return null;
  const events: string[][] = [];
  const event = (uid: string, start: Date, summary: string, description: string, location?: string) => {
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:${uid}@groad`,
        `DTSTAMP:${icsStamp(now)}`,
        `DTSTART;VALUE=DATE:${icsDay(start)}`,
        `DTEND;VALUE=DATE:${icsDay(end)}`,
        `SUMMARY:${escapeIcs(summary)}`,
        description ? `DESCRIPTION:${escapeIcs(description)}` : '',
        location ? `LOCATION:${escapeIcs(location)}` : '',
        'END:VEVENT',
      ].filter(Boolean),
    );
  };

  let offset = 0;
  for (const stage of plan.stages) {
    const date = dayOf(trip.startDate, offset);
    offset += 1 + (stage.info.restAfter ?? 0);
    if (!date || !stage.route) continue;
    const stay = stage.info.lodging;
    const parts = [
      `${formatDistance(stage.distanceM)} · ≈ ${formatDuration(stage.durationS)}`,
      stage.departure && stage.arrival ? `Départ ${clock(stage.departure)}, arrivée vers ${clock(stage.arrival)}` : '',
      stay ? `Nuit : ${[stay.name, stay.address, stay.phone, stay.ref ? `réf. ${stay.ref}` : ''].filter(Boolean).join(' · ')}` : '',
      stage.info.note ?? '',
      interestPois(stage.route).length > 0 ? `Points d’intérêt : ${interestText(interestPois(stage.route))}` : '',
    ].filter(Boolean);
    event(`${trip.id}-${stage.routeId}`, date, `${trip.name} · jour ${stage.day} : ${stage.route.name}`, parts.join('\n'), stay?.address ?? stay?.name);
    for (let r = 1; r <= (stage.info.restAfter ?? 0); r++) {
      const rest = dayOf(trip.startDate, offset - (stage.info.restAfter ?? 0) + r - 1);
      if (rest) event(`${trip.id}-${stage.routeId}-repos${r}`, rest, `${trip.name} · jour de repos`, stay ? `Nuit : ${stay.name}` : '', stay?.address ?? stay?.name);
    }
  }
  if (events.length === 0) return null;
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Groad//Voyage//FR', 'CALSCALE:GREGORIAN', ...events.flat(), 'END:VCALENDAR'].map(fold).join('\r\n');
  return { name: `${fileSlug(trip.name)}.ics`, mime: 'text/calendar', content: `${body}\r\n` };
}
