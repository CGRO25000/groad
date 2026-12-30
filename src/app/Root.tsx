import { lazy, Suspense, useEffect, useState } from 'react';
import { Logo } from '@/components/brand/Logo';
import { Splash } from '@/components/Splash';
import { activeProfile, readSessionId, type Profile } from '@/features/account/accounts';
import { AuthScreen } from '@/features/account/AuthScreen';
import { SESSION_KEY } from '@/features/account/namespace';
import { purgeDeletedProfiles } from '@/features/account/purge';
import { useLanguage } from '@/i18n/useLanguage';

// L'application (et ses stores, qui lisent l'espace du profil à leur chargement) n'est importée qu'une fois la session ouverte.
const App = lazy(async () => {
  // La carte (plus gros morceau) se charge en même temps que l'application, pas après elle.
  void import('@/features/map/MapScreen');
  const [app, setup, pwa] = await Promise.all([import('./App'), import('@/features/account/setup'), import('./pwa')]);
  setup.applyProfileSetup();
  pwa.setupPwa();
  return app;
});

function storageUsable(): boolean {
  try {
    localStorage.setItem('groad:probe', '1');
    localStorage.removeItem('groad:probe');
    return true;
  } catch {
    return false;
  }
}

function StorageBlocked() {
  return (
    <div role="alert" className="grid min-h-dvh place-items-center bg-surface p-6 text-center text-fg">
      <div className="flex max-w-sm flex-col items-center gap-3">
        <Logo size={72} decorative />
        <h1 className="text-xl font-bold">Stockage du navigateur indisponible</h1>
        <p className="text-sm text-muted">Groad enregistre profils, parcours et réglages sur l'appareil. Autorisez le stockage du site (ou quittez la navigation privée), puis rechargez la page.</p>
      </div>
    </div>
  );
}

export default function Root() {
  const [usable] = useState(storageUsable);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  // Changer de langue remonte l'application : tous les textes sont relus.
  const language = useLanguage();

  useEffect(() => {
    if (!usable) return;
    // Les données d'un profil supprimé partent avant tout chargement de store.
    void purgeDeletedProfiles()
      .catch(() => {})
      .finally(() => {
        setProfile(activeProfile(localStorage));
        setReady(true);
      });
  }, [usable]);

  // Une autre fenêtre a changé de profil ou s'est déconnectée : on recharge pour ne pas mélanger les données.
  useEffect(() => {
    if (!ready) return;
    const onStorage = (e: StorageEvent) => {
      if ((e.key === SESSION_KEY || e.key === null) && readSessionId(localStorage) !== (profile?.id ?? null)) location.reload();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [ready, profile]);

  if (!usable) return <StorageBlocked />;
  if (!ready) return <Splash message="Démarrage…" />;
  if (!profile) return <AuthScreen onAuthenticated={setProfile} />;
  return (
    <Suspense fallback={<Splash message={`Bonjour ${profile.name}`} />}>
      <App key={language} />
    </Suspense>
  );
}
