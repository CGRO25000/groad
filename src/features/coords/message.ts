import type { LngLat } from '@/lib/geo';
import { encodePlusCode } from './plusCode';
import { formatDecimal, formatDms, formatLambert93, formatLv95, inFrance, inSwitzerland, toLambert93, toLv95 } from './projections';

export interface CoordRow {
  id: 'wgs84' | 'dms' | 'lv95' | 'lambert93' | 'pluscode';
  label: string;
  value: string;
}

// Les mêmes coordonnées dans chaque système utile ; Suisse et France seulement sur leur territoire, où ces systèmes ont un sens.
export function coordRows(point: LngLat): CoordRow[] {
  const rows: CoordRow[] = [
    { id: 'wgs84', label: 'WGS84 · degrés décimaux (lat, lon)', value: formatDecimal(point) },
    { id: 'dms', label: 'WGS84 · degrés, minutes, secondes', value: formatDms(point) },
  ];
  if (inSwitzerland(point)) rows.push({ id: 'lv95', label: 'Suisse MN95 (LV95) · est / nord', value: formatLv95(toLv95(point)) });
  if (inFrance(point)) rows.push({ id: 'lambert93', label: 'France Lambert-93 · est / nord', value: formatLambert93(toLambert93(point)) });
  rows.push({ id: 'pluscode', label: 'Plus code', value: encodePlusCode(point) });
  return rows;
}

export interface RescueInfo {
  at: Date;
  accuracyM?: number;
  eleM?: number | null;
}

// Message à lire ou envoyer aux secours : les coordonnées dans tous les systèmes et un lien de carte.
export function rescueMessage(point: LngLat, info: RescueInfo): string {
  const time = info.at.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const details = [`à ${time}`, info.accuracyM !== undefined ? `précision ±${Math.round(info.accuracyM)} m` : '', info.eleM != null ? `altitude ${Math.round(info.eleM)} m` : ''].filter(Boolean).join(', ');
  const [lng, lat] = point;
  const lat5 = lat.toFixed(5);
  const lng5 = lng.toFixed(5);
  return [
    `Ma position (${details}) :`,
    ...coordRows(point).map((row) => `${row.label.split(' · ')[0]} : ${row.value}`),
    `https://www.openstreetmap.org/?mlat=${lat5}&mlon=${lng5}#map=17/${lat5}/${lng5}`,
  ].join('\n');
}
