import { create } from 'zustand';

export type Platform = 'ios' | 'android' | 'desktop';

export function platformOf(userAgent: string, maxTouchPoints = 0): Platform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  // iPadOS se présente comme un Mac, mais il est tactile.
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  return 'desktop';
}

// Application Android installée : réglages du téléphone, pas ceux d'un navigateur.
export const NATIVE_LOCATION_STEPS = [
  'Activez la localisation du téléphone (volet de réglages rapides, icône « Localisation »).',
  'Ouvrez les réglages de l’application ci-dessous > Autorisations > Position : « Autoriser pendant l’utilisation de l’appli », avec « Utiliser la position exacte ».',
  'À l’intérieur, le GPS met longtemps à accrocher : sortez ou approchez-vous d’une fenêtre.',
];

// Étapes pour rendre la position accessible à l'application, selon l'appareil.
export function locationSteps(platform: Platform): string[] {
  switch (platform) {
    case 'ios':
      return [
        'Réglages > Confidentialité et sécurité > Service de localisation : activé.',
        'Dans la même liste, ouvrez « Sites web de Safari » (ou l’application installée) et choisissez « Lorsque l’app est active ».',
        'Dans Safari, touchez « aA » dans la barre d’adresse > Réglages du site web > Localisation > Autoriser.',
      ];
    case 'android':
      return [
        'Activez la localisation de l’appareil (volet de réglages rapides).',
        'Touchez le cadenas à gauche de l’adresse (ou ⋮ > Infos sur le site) > Autorisations > Position > Autoriser.',
        'Dans Réglages > Applications > votre navigateur > Autorisations, la position doit être autorisée.',
      ];
    default:
      return [
        'Cliquez sur l’icône à gauche de l’adresse > Autorisations pour ce site > Position > Autoriser.',
        'Vérifiez que la localisation est activée dans les réglages du système.',
      ];
  }
}

interface GpsHelpState {
  open: boolean;
  show: () => void;
  hide: () => void;
}

export const useGpsHelpStore = create<GpsHelpState>()((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));
