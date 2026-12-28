// Services tiers que Groad interroge avec l'accord de l'utilisateur. Module sans dépendance : l'assistant d'accueil l'affiche avant la connexion.
export const SERVICE_HOSTS = {
  routing: 'brouter.de',
  geocoding: 'photon.komoot.io',
  geocodingExact: 'nominatim.openstreetmap.org',
  geocodingFallback: 'geocoding-api.open-meteo.com',
  osm: 'overpass-api.de',
  weather: 'api.open-meteo.com',
} as const;
