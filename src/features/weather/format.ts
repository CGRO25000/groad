import type { Alert } from './plan';

export const clock = (ms: number) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const km = (m: number) => `km ${(m / 1000).toFixed(0)}`;
export const num = (v: number | null, digits = 0) => (v === null ? '—' : v.toFixed(digits).replace('.', ','));

export function alertText(a: Alert): string {
  const r = a.sample.reading!;
  const where = `${km(a.sample.alongM)} vers ${clock(a.sample.ms)}`;
  switch (a.kind) {
    case 'storm':
      return `Orage possible, ${where}.`;
    case 'rain':
      return `Pluie, ${where} : ${num(r.precipMm, 1)} mm/h${r.precipProb !== null ? ` (probabilité ${num(r.precipProb)} %)` : ''}.`;
    case 'wind':
      return `Vent fort, ${where} : ${num(r.windKmh)} km/h, rafales ${num(r.gustKmh)} km/h.`;
    case 'cold':
      return `Gel possible, ${where} : ${num(r.tempC)} °C.`;
    case 'heat':
      return `Forte chaleur, ${where} : ${num(r.tempC)} °C.`;
  }
}
