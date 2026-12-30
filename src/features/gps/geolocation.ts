import { isNative } from '@/lib/platform';
import type { Fix } from './gpsStore';

export type GpsFailure = 'unsupported' | 'insecure' | 'denied' | 'servicesOff' | 'unavailable' | 'timeout';

export const GPS_MESSAGES: Record<GpsFailure, string> = {
  unsupported: "La géolocalisation n'est pas disponible sur cet appareil.",
  insecure: 'La géolocalisation exige une connexion HTTPS (ou localhost).',
  denied: 'Accès à la position refusé. Autorisez la localisation pour ce site dans les réglages du navigateur.',
  servicesOff: 'La localisation du téléphone est désactivée. Activez-la dans les réglages rapides, puis réessayez.',
  unavailable: 'Position indisponible. Vérifiez que le GPS est activé et que le ciel est dégagé.',
  timeout: "Délai dépassé pour obtenir la position GPS. Réessayez à l'extérieur.",
};

// Application Android : l'autorisation se règle dans les réglages de l'application, pas dans ceux d'un navigateur.
const NATIVE_DENIED = "Accès à la position refusé. Autorisez la localisation pour Groad dans les réglages de l'application.";

export const gpsMessage = (failure: GpsFailure): string => (failure === 'denied' && isNative() ? NATIVE_DENIED : GPS_MESSAGES[failure]);

export function toFix({ coords, timestamp }: GeolocationPosition): Fix {
  return {
    lng: coords.longitude,
    lat: coords.latitude,
    accuracy: coords.accuracy,
    altitude: coords.altitude,
    heading: coords.heading,
    speed: coords.speed,
    timestamp,
  };
}

export function failureFromError(error: GeolocationPositionError): GpsFailure {
  if (error.code === error.PERMISSION_DENIED) return 'denied';
  if (error.code === error.TIMEOUT) return 'timeout';
  return 'unavailable';
}

export function checkGeolocationSupport(): GpsFailure | null {
  if (!window.isSecureContext) return 'insecure';
  if (!('geolocation' in navigator)) return 'unsupported';
  return null;
}
