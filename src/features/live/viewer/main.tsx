import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/index.css';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import LiveViewer from './LiveViewer';
import GroupViewer from './GroupViewer';
import { idsFromHash } from '../liveCore';

const groupIds = idsFromHash(location.hash);

// Un autre lien collé dans la même page : on repart de zéro plutôt que de mélanger deux suivis.
window.addEventListener('hashchange', () => location.reload());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {groupIds.length > 1 ? <GroupViewer ids={groupIds} /> : <LiveViewer />}
    </ErrorBoundary>
  </StrictMode>,
);
