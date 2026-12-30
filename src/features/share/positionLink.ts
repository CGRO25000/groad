// Lien de position : la position est dans le fragment (#pos=…), qui n'est jamais envoyé au serveur d'hébergement, et la page de suivi (live.html) la montre sur une carte sans compte ni service en ligne.
export const POSITION_PARAM = 'pos';
const NAME_MAX = 40;

export interface SharedPosition {
  lat: number;
  lng: number;
  // Précision annoncée (m), null si inconnue.
  accuracyM: number | null;
  // Heure de la mesure (ms), null si inconnue.
  at: number | null;
  // Nom de la personne, vide si non donné.
  name: string;
}

const clean = (text: string) => text.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

// Adresse à envoyer : la page de suivi, avec la position en fragment.
export function positionUrl(origin: string, base: string, p: { lat: number; lng: number; accuracyM: number; at: number; name?: string }): string {
  const values = [p.lat.toFixed(5), p.lng.toFixed(5), String(Math.max(0, Math.round(p.accuracyM))), String(Math.round(p.at / 1000))];
  const name = clean(p.name ?? '');
  return `${origin}${base}live.html#${POSITION_PARAM}=${values.join(',')}${name ? `&n=${encodeURIComponent(name)}` : ''}`;
}

const POSITION_PATTERN = /^(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)(?:,(\d{1,6}))?(?:,(\d{9,11}))?$/;

// Position lue dans le fragment d'une page ; null si le lien n'en contient pas, ou si elle est hors limites.
export function positionFromHash(hash: string): SharedPosition | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const match = POSITION_PATTERN.exec(params.get(POSITION_PARAM) ?? '');
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  return {
    lat,
    lng,
    accuracyM: match[3] === undefined ? null : Number(match[3]),
    at: match[4] === undefined ? null : Number(match[4]) * 1000,
    name: clean(params.get('n') ?? ''),
  };
}

// Itinéraire jusqu'à la position, ouvert dans l'application de cartes du destinataire.
export const directionsUrl = (lat: number, lng: number): string => `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(5)},${lng.toFixed(5)}`;

export const osmUrl = (lat: number, lng: number): string => `https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lng.toFixed(5)}#map=17/${lat.toFixed(5)}/${lng.toFixed(5)}`;
