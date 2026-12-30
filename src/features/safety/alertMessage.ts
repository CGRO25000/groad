import { t } from '@/i18n/i18n';

export type AlertReason = 'crash' | 'timer' | 'manual';

export interface EmergencyNumber {
  number: string;
  label: string;
}

// 112 fonctionne dans toute l'Europe et, sur mobile, sur n'importe quel réseau disponible.
export const EMERGENCY_NUMBERS: EmergencyNumber[] = [
  { number: '112', label: 'Urgences (Europe)' },
  { number: '144', label: 'Ambulance (Suisse)' },
  { number: '1414', label: 'Rega, secours aérien (Suisse)' },
  { number: '15', label: 'SAMU (France)' },
];

// Numéro de téléphone nettoyé : chiffres, un « + » initial. Vide si ce n'est pas un numéro plausible.
export function cleanPhone(input: string): string {
  const trimmed = input.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 15) return '';
  return `${trimmed.startsWith('+') ? '+' : ''}${digits}`;
}

export const osmLink = (lat: number, lng: number): string =>
  `https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lng.toFixed(5)}#map=17/${lat.toFixed(5)}/${lng.toFixed(5)}`;

export interface AlertInput {
  reason: AlertReason;
  name: string;
  position: { lat: number; lng: number; at: number } | null;
  liveUrl: string | null;
  // Heure de retour annoncée (ms), pour la minuterie.
  returnBy: number | null;
  now: number;
}

const clock = (ms: number): string => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// Message envoyé au contact d'urgence : qui, pourquoi, où, et le lien pour voir la position en direct.
export function alertText({ reason, name, position, liveUrl, returnBy, now }: AlertInput): string {
  const who = name.trim() || t('Un utilisateur de Groad');
  const lines: string[] = [];
  if (reason === 'crash') lines.push(t('ALERTE : {who} a peut-être fait une chute et ne répond pas.', { who }));
  else if (reason === 'timer') lines.push(t("ALERTE : {who} devait être rentré à {time} et ne donne pas de nouvelles.", { who, time: returnBy ? clock(returnBy) : '—' }));
  else lines.push(t("{who} demande de l'aide.", { who }));
  if (position) {
    const ageMin = Math.max(0, Math.round((now - position.at) / 60_000));
    lines.push(t('Dernière position connue (il y a {min} min) : {link}', { min: ageMin, link: osmLink(position.lat, position.lng) }));
    lines.push(`${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`);
  } else {
    lines.push(t('Position GPS inconnue.'));
  }
  if (liveUrl) lines.push(t('Suivi en direct : {link}', { link: liveUrl }));
  lines.push(t("Envoyé par Groad. Appelez-moi, et si je ne réponds pas, alertez les secours (112)."));
  return lines.join('\n');
}

export const smsUrl = (phone: string, text: string): string => `sms:${phone}${/iPhone|iPad|iPod/i.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(text)}`;

export const whatsappUrl = (phone: string, text: string): string => `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

// Heure de retour d'aujourd'hui ou, si elle est déjà passée, de demain, depuis un champ « HH:MM ». null si le texte n'est pas une heure.
export function nextTimeOfDay(hhmm: string, now: number): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  const date = new Date(now);
  date.setHours(hours, minutes, 0, 0);
  if (date.getTime() <= now) date.setDate(date.getDate() + 1);
  return date.getTime();
}
