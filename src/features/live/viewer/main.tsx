import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/index.css';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { showOutdatedNotice } from '@/app/browserSupport';
import LiveViewer from './LiveViewer';
import GroupViewer from './GroupViewer';
import PositionViewer from './PositionViewer';
import { positionFromHash } from '@/features/share/positionLink';
import { idsFromHash } from '../liveCore';

showOutdatedNotice();

// Lien de position (#pos=…) : une position envoyée une fois, sans service de suivi.
const sharedPosition = positionFromHash(location.hash);
const groupIds = sharedPosition ? [] : idsFromHash(location.hash);

// Un autre lien collé dans la même page : on repart de zéro plutôt que de mélanger deux suivis.
window.addEventListener('hashchange', () => location.reload());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {sharedPosition ? <PositionViewer position={sharedPosition} /> : groupIds.length > 1 ? <GroupViewer ids={groupIds} /> : <LiveViewer />}
    </ErrorBoundary>
  </StrictMode>,
);
