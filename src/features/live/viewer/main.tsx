import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/index.css';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import LiveViewer from './LiveViewer';

// Un autre lien collé dans la même page : on repart de zéro plutôt que de mélanger deux suivis.
window.addEventListener('hashchange', () => location.reload());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LiveViewer />
    </ErrorBoundary>
  </StrictMode>,
);
