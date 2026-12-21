import type { Polygon } from 'geojson';

export type LngLat = [lng: number, lat: number];

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

export function haversineM([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

// Cap initial de a vers b, en degrés [0, 360).
export function bearingDeg([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return normalizeDeg(toDeg(Math.atan2(y, x)));
}

// Écart signé le plus court de a vers b, dans ]-180, 180].
export function angleDiffDeg(a: number, b: number): number {
  const d = normalizeDeg(b - a);
  return d > 180 ? d - 360 : d;
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

export function cardinal(deg: number): string {
  return CARDINALS[Math.round(normalizeDeg(deg) / 45) % 8];
}

export function destinationPoint([lng, lat]: LngLat, bearingDeg: number, distanceM: number): LngLat {
  const d = distanceM / EARTH_RADIUS_M;
  const theta = toRad(bearingDeg);
  const phi1 = toRad(lat);
  const lambda1 = toRad(lng);
  const phi2 = Math.asin(Math.sin(phi1) * Math.cos(d) + Math.cos(phi1) * Math.sin(d) * Math.cos(theta));
  const lambda2 =
    lambda1 +
    Math.atan2(Math.sin(theta) * Math.sin(d) * Math.cos(phi1), Math.cos(d) - Math.sin(phi1) * Math.sin(phi2));
  return [toDeg(lambda2), toDeg(phi2)];
}

export function circlePolygon(center: LngLat, radiusM: number, steps = 48): Polygon {
  const ring: LngLat[] = [];
  for (let i = 0; i < steps; i++) ring.push(destinationPoint(center, (i * 360) / steps, radiusM));
  ring.push(ring[0]);
  return { type: 'Polygon', coordinates: [ring] };
}

// Distance cumulée (m) à chaque sommet d'une ligne.
export function cumulativeM(coords: LngLat[]): number[] {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversineM(coords[i - 1], coords[i]));
  return cum;
}

// Point situé à une distance donnée du début d'une ligne (bornée à ses extrémités).
export function interpolateAlong(coords: LngLat[], cum: number[], distanceM: number): LngLat {
  if (distanceM <= 0) return coords[0];
  if (distanceM >= cum[cum.length - 1]) return coords[coords.length - 1];
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= distanceM) lo = mid;
    else hi = mid;
  }
  const span = cum[hi] - cum[lo];
  const t = span > 0 ? (distanceM - cum[lo]) / span : 0;
  return [coords[lo][0] + (coords[hi][0] - coords[lo][0]) * t, coords[lo][1] + (coords[hi][1] - coords[lo][1]) * t];
}
