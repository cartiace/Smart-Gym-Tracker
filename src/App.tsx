import React, { useEffect, useRef } from 'react';
import { AppShell } from './components/layout/AppShell';
import { RestTimerBar } from './components/layout/RestTimerBar';
import { UpdateModal } from './components/layout/UpdateModal';
import { ToastContainer } from './components/ui/primitives';
import { updateUserPreferences } from './db/repository';
import { checkForAppUpdate } from './lib/app-updates';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { WorkoutsPage } from './pages/WorkoutsPage';
import { ExerciseLibraryPage } from './pages/ExerciseLibraryPage';
import { ExerciseDetailPage } from './pages/ExerciseDetailPage';
import { ActiveWorkoutPage } from './pages/ActiveWorkoutPage';
import { HistoryPage } from './pages/HistoryPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ProfilePage } from './pages/ProfilePage';
import { useAuthStore } from './store/useAuthStore';
import { useAppStore } from './store/useAppStore';
import { Zap } from 'lucide-react';

export const App: React.FC = () => {
  const { currentUser, initialized, initialize } = useAuthStore();
  const {
    route,
    preferences,
    hydrated,
    refresh,
    toasts,
    dismissToast,
    availableUpdate,
    setAvailableUpdate,
    toast,
  } = useAppStore();
  const checkedUpdateRef = useRef(false);

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    if (currentUser) {
      refresh(currentUser.id);
    }
  }, [currentUser?.id, refresh]);

  // Apply dark / light / system theme class cleanly to <html>
  useEffect(() => {
    const mode = preferences?.theme ?? 'dark';
    const root = document.documentElement;
    const apply = (isLight: boolean) => {
      root.classList.toggle('light', isLight);
      root.classList.toggle('dark', !isLight);
    };
    if (mode === 'light') {
      apply(true);
    } else if (mode === 'dark') {
      apply(false);
    } else {
      const mql = window.matchMedia('(prefers-color-scheme: light)');
      apply(mql.matches);
      const handler = (e: MediaQueryListEvent) => apply(e.matches);
      mql.addEventListener('change', handler);
      return () => mql.removeEventListener('change', handler);
    }
  }, [preferences?.theme]);

  // Check GitHub Releases once per app launch if enabled (fails silently when offline)
  useEffect(() => {
    if (!currentUser || !hydrated || !preferences || checkedUpdateRef.current) return;
    if (preferences.auto_check_updates === false) return;
    if (route === 'active-workout') return;
    checkedUpdateRef.current = true;

    void checkForAppUpdate().then((res) => {
      if (res.status !== 'update_available' || !res.update) return;
      if (preferences.skipped_update_version === res.update.version) return;
      setAvailableUpdate(res.update);
    });
  }, [currentUser, hydrated, preferences, route, setAvailableUpdate]);

  if (!initialized || (currentUser && !hydrated)) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex flex-col items-center justify-center gap-4">
        <div className="h-12 w-12 rounded-2xl bg-[var(--accent)] text-[var(--accent-text)] flex items-center justify-center animate-pulse">
          <Zap className="h-6 w-6 fill-current" />
        </div>
        <div className="font-display text-sm font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          Loading Smart Gym…
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <AuthPage />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const renderPage = () => {
    switch (route) {
      case 'home':
        return <DashboardPage />;
      case 'workouts':
        return <WorkoutsPage />;
      case 'library':
        return <ExerciseLibraryPage />;
      case 'exercise-detail':
        return <ExerciseDetailPage />;
      case 'active-workout':
        return <ActiveWorkoutPage />;
      case 'history':
        return <HistoryPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'profile':
        return <ProfilePage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <>
      <AppShell>{renderPage()}</AppShell>
      {route !== 'active-workout' && <RestTimerBar />}
      <UpdateModal
        update={availableUpdate}
        onClose={() => setAvailableUpdate(null)}
        onSkip={async (version) => {
          setAvailableUpdate(null);
          if (!currentUser) return;
          await updateUserPreferences(currentUser.id, { skipped_update_version: version });
          await refresh();
          toast({
            title: `Skipped v${version}`,
            description: 'You will still be notified when a newer version is released.',
          });
        }}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
};

export default App;
