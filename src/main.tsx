import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { captureInstallPrompt } from './app/installPrompt';
import { showOutdatedNotice } from './app/browserSupport';
import Root from './app/Root';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initI18n } from './i18n/i18n';

captureInstallPrompt();
showOutdatedNotice();

// Le dictionnaire de la langue choisie se charge avant le premier affichage ; s'il échoue, l'interface reste en français.
void initI18n().finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <Root />
      </ErrorBoundary>
    </StrictMode>,
  ),
);
