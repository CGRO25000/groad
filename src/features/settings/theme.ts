export const THEMES = ['light', 'dark', 'night'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABELS: Record<Theme, string> = {
  light: 'Clair',
  dark: 'Sombre',
  night: 'Nuit',
};

// Couleur de la barre système (meta theme-color) par thème.
export const THEME_CHROME: Record<Theme, string> = {
  light: '#f4f2ee',
  dark: '#1e2126',
  night: '#0e0f11',
};
