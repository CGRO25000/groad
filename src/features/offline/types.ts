// Carte téléchargée pour un parcours : les adresses des tuiles gardées dans le cache hors ligne.
export interface OfflineArea {
  // « route:<id> » ou « track:<id> ».
  id: string;
  ownerId: string;
  name: string;
  // Clés de cache (voir cacheKey) des tuiles de cette zone.
  urls: string[];
  tiles: number;
  // Taille indicative (octets transférés) des tuiles téléchargées pour cette zone.
  bytes: number;
  // Tuiles que le serveur n'a pas pu fournir : la zone est alors incomplète.
  missing: number;
  at: number;
}

export type OfflineSummary = Omit<OfflineArea, 'urls'>;
