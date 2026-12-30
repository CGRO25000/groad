import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Logo } from './brand/Logo';
import { sendCrashReport } from '@/features/feedback/crashReport';

// Dernier filet : une erreur de rendu ou un morceau de code introuvable (nouvelle version publiée) affiche un écran clair au lieu d'une page blanche.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Groad : erreur inattendue', error, info.componentStack);
    sendCrashReport(error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="grid min-h-dvh place-items-center bg-surface p-6 text-center text-fg">
        <div className="flex max-w-sm flex-col items-center gap-3">
          <Logo size={72} decorative />
          <h1 className="text-xl font-bold">Groad a rencontré un problème</h1>
          <p className="text-sm text-muted">Vos données sont intactes. Rechargez l'application ; si le problème revient, mettez-la à jour ou réessayez plus tard.</p>
          <button
            type="button"
            onClick={() => location.reload()}
            className="mt-2 min-h-12 rounded-2xl bg-accent px-6 text-base font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Recharger
          </button>
        </div>
      </div>
    );
  }
}
