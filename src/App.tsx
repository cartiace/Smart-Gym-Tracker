import React, { useEffect } from 'react';
import { AppShell } from './components/layout/AppShell';
import { RestTimerBar } from './components/layout/RestTimerBar';
import { ToastContainer } from './components/ui/primitives';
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
  const { route, preferences, hydrated, refresh, toasts, dismissToast } = useAppStore();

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
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
};

export default App;
