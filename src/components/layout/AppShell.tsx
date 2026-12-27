import React from 'react';
import {
  Home,
  Dumbbell,
  History,
  BarChart3,
  User as UserIcon,
  Play,
  BookOpen,
  Zap,
} from 'lucide-react';
import type { AppRoute } from '../../types/domain';
import { useAppStore } from '../../store/useAppStore';
import { cn, formatDuration } from '../../lib/utils';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'workouts', label: 'Workouts', icon: Dumbbell },
  { id: 'history', label: 'History', icon: History },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'profile', label: 'Profile', icon: UserIcon },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const route = useAppStore((s) => s.route);
  const navigate = useAppStore((s) => s.navigate);
  const activeSession = useAppStore((s) => s.activeSession);
  const isFullscreenWorkout = route === 'active-workout';

  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') return;
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeSession]);

  const activeElapsedSec = activeSession
    ? Math.max(
        0,
        Math.floor(
          ((activeSession.status === 'paused' && activeSession.paused_at
            ? new Date(activeSession.paused_at).getTime()
            : Date.now()) -
            new Date(activeSession.started_at).getTime() -
            (activeSession.accumulated_pause_ms || 0)) /
            1000
        )
      )
    : 0;

  if (isFullscreenWorkout) {
    return <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">{children}</div>;
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-60 lg:w-64 md:fixed md:inset-y-0 md:left-0 bg-[var(--surface)] border-r border-[var(--border)] z-20">
        <div className="px-5 py-6 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-[var(--accent)] text-[var(--accent-text)] flex items-center justify-center shadow-[0_0_24px_rgba(200,241,53,0.22)]">
            <Zap className="h-5 w-5 fill-current" />
          </div>
          <div>
            <div className="font-display font-bold text-base tracking-tight text-[var(--text)] leading-none">
              SMART GYM
            </div>
            <div className="text-[11px] text-[var(--text-dim)] font-medium mt-1">
              Intelligent Tracker
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active =
              route === item.id ||
              (item.id === 'workouts' && (route === 'library' || route === 'exercise-detail'));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={cn(
                  'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer',
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]'
                )}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                {item.label}
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => navigate('library')}
              className={cn(
                'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer',
                route === 'library'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]'
              )}
            >
              <BookOpen className="h-4.5 w-4.5 shrink-0" />
              Exercise Library
            </button>
          </div>
        </nav>

        {activeSession && (
          <div className="p-3 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => navigate('active-workout')}
              className="w-full rounded-2xl bg-[var(--accent)] text-[var(--accent-text)] p-3 text-left flex items-center justify-between gap-2 cursor-pointer hover:bg-[var(--accent-hover)] transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                  {activeSession.status === 'paused' ? 'Paused Workout' : 'Live Workout'}
                </div>
                <div className="text-sm font-bold truncate">
                  {activeSession.workout_day_name_snapshot}
                </div>
                <div className="text-xs font-semibold tabular-nums opacity-85">
                  {formatDuration(activeElapsedSec)}
                </div>
              </div>
              <Play className="h-5 w-5 fill-current shrink-0" />
            </button>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 md:pl-60 lg:pl-64 flex flex-col min-h-screen">
        {/* Mobile sticky resume banner */}
        {activeSession && (
          <div className="md:hidden sticky top-0 z-30 pt-safe bg-[var(--accent)] text-[var(--accent-text)] px-4 py-2.5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigate('active-workout')}
              className="flex-1 flex items-center justify-between text-left cursor-pointer min-w-0"
            >
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider block opacity-80">
                  {activeSession.status === 'paused' ? 'Workout Paused' : 'Active Workout'}
                </span>
                <span className="text-sm font-bold truncate block">
                  {activeSession.workout_day_name_snapshot}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-bold tabular-nums">{formatDuration(activeElapsedSec)}</span>
                <span className="h-8 px-3 rounded-lg bg-[var(--accent-text)] text-[var(--accent)] text-xs font-bold flex items-center gap-1">
                  Resume <Play className="h-3 w-3 fill-current" />
                </span>
              </div>
            </button>
          </div>
        )}

        <main
          className={cn(
            'flex-1 min-w-0 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-28 md:pb-12',
            activeSession ? 'pt-5' : 'pt-[max(1.25rem,env(safe-area-inset-top))] md:pt-5'
          )}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--surface)]/95 backdrop-blur-lg border-t border-[var(--border)] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active =
              route === item.id ||
              (item.id === 'workouts' && (route === 'library' || route === 'exercise-detail'));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors cursor-pointer',
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-dim)] hover:text-[var(--text)]'
                )}
              >
                <div
                  className={cn(
                    'h-7 w-11 rounded-full flex items-center justify-center transition-colors',
                    active && 'bg-[var(--accent-soft)]'
                  )}
                >
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
