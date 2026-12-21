import { useEffect } from 'react';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { useDisplayTheme, watchNight } from '@/features/settings/displayTheme';
import { THEME_CHROME } from '@/features/settings/theme';

// Reporte thème et mode gants sur <html> (lu par le CSS) et sur la barre système.
export function useThemeEffect() {
  const theme = useDisplayTheme();
  const gloveMode = useSettingsStore((s) => s.gloveMode);

  useEffect(() => watchNight(), []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_CHROME[theme]);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.glove = String(gloveMode);
  }, [gloveMode]);
}
