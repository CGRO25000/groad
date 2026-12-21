const nf = (digits: number) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const NF0 = nf(0);
const NF1 = nf(1);
const NF2 = nf(2);

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${NF0.format(Math.round(meters))} m`;
  const km = meters / 1000;
  return `${(km < 100 ? NF1 : NF0).format(km)} km`;
}

// Compteur de trajet : toujours en km, deux décimales.
export function formatTripKm(meters: number): string {
  return NF2.format(meters / 1000);
}

export function formatSpeedKmh(metersPerSecond: number): string {
  return NF0.format(Math.round(metersPerSecond * 3.6));
}

export function formatElevation(meters: number): string {
  return `${NF0.format(Math.round(meters))} m`;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  return `${h} h ${String(minutes % 60).padStart(2, '0')}`;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Taille de fichier : « 850 Ko », « 12,4 Mo ».
export function formatBytes(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} Ko`;
  const mb = bytes / 1_000_000;
  return `${mb < 100 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} Mo`;
}
