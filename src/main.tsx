import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { captureInstallPrompt } from './app/installPrompt';
import Root from './app/Root';
import { ErrorBoundary } from './components/ErrorBoundary';

captureInstallPrompt();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
);
