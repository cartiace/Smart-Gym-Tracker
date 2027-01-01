import React, { useMemo } from 'react';
import {
  Play,
  Flame,
  Trophy,
  Dumbbell,
  Calendar,
  TrendingUp,
  ChevronRight,
  Moon,
  Sparkles,
  Plus,
  CheckCircle2,
  Clock,
  MapPin,
} from 'lucide-react';
import { Card, Button, Badge, EmptyState, Select } from '../components/ui/primitives';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { resolveCycleState } from '../lib/cycle-engine';
import { resolveProgressionGymKey } from '../lib/gym-scope';
import { computeWeeklyStats, computeWorkoutStreak, generateSmartInsights } from '../lib/analytics-engine';
import { toLocalDateKey } from '../lib/calendar-ics';
import { computeOverallStrengthRanks } from '../lib/strength-ranks';
import { RankBadge } from '../components/analytics/RankBadge';
import { logRestDayComplete, logUnscheduledRestDay, setActiveGym, startWorkoutSession } from '../db/repository';
import {
  formatDurationHuman,
  formatRelativeDate,
  formatTargetPattern,
  formatVolume,
  formatWeight,
} from '../lib/utils';

export const DashboardPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const {
    preferences,
    gyms,
    templates,
    days,
    workoutExercises,
    exercises,
    progressionSettings,
    sessions,
    completedExercises,
    completedSets,
    personalRecords,
    activeSession,
    navigate,
    refresh,
    toast,
  } = useAppStore();

  const unit = preferences?.weight_unit ?? 'kg';
  const activeGym = useMemo(
    () => gyms.find((g) => g.id === preferences?.active_gym_id) ?? gyms[0] ?? null,
    [gyms, preferences?.active_gym_id]
  );
  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === preferences?.active_template_id) ?? templates.find((t) => t.is_active) ?? templates[0] ?? null,
    [templates, preferences]
  );

  const templateDays = useMemo(
    () => (activeTemplate ? days.filter((d) => d.template_id === activeTemplate.id) : []),
    [activeTemplate, days]
  );

  const cycle = useMemo(() => resolveCycleState(activeTemplate, templateDays), [activeTemplate, templateDays]);
  const todayBlock = cycle.currentDay;
  const activePillRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    activePillRef.current?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [todayBlock?.id]);

  const todayExercises = useMemo(() => {
    if (!todayBlock || todayBlock.day_type !== 'workout') return [];
    const exMap = new Map(exercises.map((e) => [e.id, e]));
    return workoutExercises
      .filter((we) => we.workout_day_id === todayBlock.id)
      .sort((a, b) => a.order_index - b.order_index)
      .map((we) => {
        const ex = exMap.get(we.exercise_id);
        const gymKey = resolveProgressionGymKey(ex?.equipment_type, activeGym?.id);
        const progression = progressionSettings.find(
          (p) => p.exercise_id === we.exercise_id && p.gym_id === gymKey
        );
        return { we, exercise: ex, progression };
      })
      .filter((x) => Boolean(x.exercise));
  }, [todayBlock, workoutExercises, exercises, progressionSettings, activeGym?.id]);

  const weekly = useMemo(() => computeWeeklyStats(sessions), [sessions]);
  const defaultRestWeekdays = preferences?.default_rest_weekdays ?? [];
  const streak = useMemo(
    () => computeWorkoutStreak(sessions, defaultRestWeekdays),
    [sessions, defaultRestWeekdays]
  );
  const todayKey = toLocalDateKey(new Date());
  const isTodayDefaultRest = defaultRestWeekdays.includes(new Date().getDay());
  const hasCompletedWorkoutToday = sessions.some(
    (s) =>
      s.status === 'completed' &&
      s.workout_type === 'workout' &&
      s.completed_at &&
      toLocalDateKey(new Date(s.completed_at)) === todayKey
  );
  const overallRank = useMemo(
    () =>
      preferences?.ranks_enabled === false
        ? null
        : computeOverallStrengthRanks({
            sessions,
            completedExercises,
            completedSets,
            bodyweightKg: preferences?.bodyweight_kg,
            sex: preferences?.bodyweight_sex ?? 'male',
          }),
    [preferences?.ranks_enabled, preferences?.bodyweight_kg, preferences?.bodyweight_sex, sessions, completedExercises, completedSets]
  );
  const recentWorkouts = useMemo(
    () => sessions.filter((s) => s.status === 'completed').slice(0, 4),
    [sessions]
  );

  const insights = useMemo(
    () =>
      generateSmartInsights(
        { sessions, completedExercises, completedSets, personalRecords, exercises },
        unit
      ),
    [sessions, completedExercises, completedSets, personalRecords, exercises, unit]
  );

  const recentPrs = useMemo(() => {
    const exMap = new Map(exercises.map((e) => [e.id, e.name]));
    return personalRecords.slice(0, 4).map((pr) => ({
      ...pr,
      exerciseName: exMap.get(pr.exercise_id) ?? 'Exercise',
    }));
  }, [personalRecords, exercises]);

  const handleStartToday = async () => {
    if (!currentUser) return;
    if (activeSession) {
      navigate('active-workout');
      return;
    }
    await startWorkoutSession(currentUser.id, {
      templateId: activeTemplate?.id ?? null,
      workoutDayId: todayBlock?.day_type === 'workout' ? todayBlock.id : null,
      customName: todayBlock?.day_type === 'workout' ? todayBlock.name : 'Quick Workout',
      gymId: activeGym?.id ?? null,
    });
    await refresh();
    navigate('active-workout');
  };

  const handleStartQuickWorkout = async () => {
    if (!currentUser) return;
    await startWorkoutSession(currentUser.id, {
      templateId: null,
      workoutDayId: null,
      customName: 'Quick Workout',
    });
    await refresh();
    navigate('active-workout');
  };

  const handleCompleteRestDay = async () => {
    if (!currentUser || !activeTemplate || !todayBlock) return;
    const { nextDay } = await logRestDayComplete(currentUser.id, activeTemplate.id, todayBlock.id);
    await refresh();
    toast({
      title: 'Rest day logged',
      description: nextDay ? `Next up in your cycle: ${nextDay.name}` : 'Recovery block completed.',
      variant: 'success',
    });
  };

  const handleLogUnscheduledRest = async () => {
    if (!currentUser) return;
    await logUnscheduledRestDay(currentUser.id, activeTemplate?.name ?? 'Recovery');
    await refresh();
    toast({
      title: 'Rest day logged',
      description: todayBlock
        ? `${todayBlock.name} stays queued as your next workout.`
        : 'Recorded cleanly in your consistency history.',
      variant: 'success',
    });
  };

  const greeting = (() => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 18) return 'Good afternoon';
    return 'Good evening';
  })();

  const totalCompletedSetsAllTime = sessions
    .filter((s) => s.status === 'completed')
    .reduce((sum, s) => sum + s.total_sets_completed, 0);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--accent)]">
            {greeting}{currentUser?.display_name && !currentUser.is_guest ? `, ${currentUser.display_name}` : ''}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)] mt-1">
            {activeTemplate ? activeTemplate.name : 'Dashboard'}
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            {activeTemplate && todayBlock
              ? `${cycle.completedBlocksLabel} • Advances on completed sessions`
              : 'Build your custom training split or jump right into a session'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {overallRank && (
            <button
              type="button"
              onClick={() => navigate('analytics')}
              className="h-9 pl-1.5 pr-3 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] hover:border-[var(--accent)] inline-flex items-center gap-2 cursor-pointer transition-colors"
              title="View Strength Ranks & Badges"
            >
              <RankBadge tier={overallRank.overallTier} size="sm" className="!w-6 !h-6 [&>svg]:w-6 [&>svg]:h-6" />
              <span className="text-xs font-bold" style={{ color: overallRank.overallTier.accentHex }}>
                {overallRank.overallTier.name}
              </span>
            </button>
          )}
          {gyms.length > 1 && activeGym && (
            <div className="min-w-[140px]">
              <Select
                value={activeGym.id}
                aria-label="Select active gym"
                onChange={async (e) => {
                  if (!currentUser) return;
                  await setActiveGym(currentUser.id, e.target.value);
                  await refresh();
                  const picked = gyms.find((g) => g.id === e.target.value);
                  toast({
                    title: `Switched to ${picked?.name ?? 'gym'}`,
                    description: 'Machine & cable targets updated. Dumbbell & Barbell stay shared.',
                  });
                }}
                className="h-9 text-xs py-1.5"
              >
                {gyms.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {gyms.length === 1 && activeGym && (
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="h-9 px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent)] inline-flex items-center gap-1.5 cursor-pointer"
              title="Manage gyms in Profile"
            >
              <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" /> {activeGym.name}
            </button>
          )}
          {!activeSession && (
            <Button variant="secondary" size="sm" onClick={handleStartQuickWorkout}>
              <Plus className="h-4 w-4" /> Quick Log
            </Button>
          )}
          {!activeSession && todayBlock?.day_type !== 'rest' && (
            <Button variant="secondary" size="sm" onClick={handleLogUnscheduledRest}>
              <Moon className="h-4 w-4 text-[#38bdf8]" /> Rest Day
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => navigate('workouts')}>
            Manage Splits
          </Button>
        </div>
      </div>

      {/* Hero: Today's Workout OR Rest Day OR Setup Empty State */}
      {!activeTemplate || !todayBlock ? (
        <EmptyState
          icon={<Dumbbell className="h-6 w-6" />}
          title="Create your first workout split"
          description="SMART GYM never forces a predefined routine. Build a custom split of any length — PPLUL, PPL + Arms, or add rest days wherever you want."
          action={
            <div className="flex flex-wrap gap-2.5 justify-center">
              <Button onClick={() => navigate('workouts')}>
                <Plus className="h-4 w-4" /> Create Split
              </Button>
              <Button variant="secondary" onClick={handleStartQuickWorkout}>
                <Play className="h-4 w-4 fill-current" /> Start Empty Workout
              </Button>
            </div>
          }
        />
      ) : todayBlock.day_type === 'rest' ? (
        <Card className="p-5 sm:p-6 bg-gradient-to-br from-[#11191d] via-[var(--surface)] to-[var(--surface)] border-[rgba(56,189,248,0.25)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Badge variant="info">
                  <Moon className="h-3 w-3" /> Rest & Recovery
                </Badge>
                <span className="text-xs text-[var(--text-muted)]">{cycle.completedBlocksLabel}</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text)]">
                {todayBlock.name}
              </h2>
              <p className="text-sm text-[var(--text-muted)] max-w-lg">
                Recovery drives progressive overload. Hydrate, sleep well, and advance your cycle when ready.
                {cycle.nextDayAfterCurrent && (
                  <>
                    {' '}Next block: <strong className="text-[var(--text)]">{cycle.nextDayAfterCurrent.name}</strong>.
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
              <Button onClick={handleCompleteRestDay}>
                <CheckCircle2 className="h-4.5 w-4.5" /> Complete Rest Day
              </Button>
              <Button variant="secondary" onClick={handleStartQuickWorkout}>
                Train Anyway
              </Button>
            </div>
          </div>
        </Card>
      ) : !activeSession && isTodayDefaultRest && !hasCompletedWorkoutToday ? (
        <Card className="p-5 sm:p-6 bg-gradient-to-br from-[#11191d] via-[var(--surface)] to-[var(--surface)] border-[rgba(56,189,248,0.25)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="info">
                  <Moon className="h-3 w-3" /> Default Rest Day
                </Badge>
                <span className="text-xs text-[var(--text-muted)]">
                  {new Date().toLocaleDateString(undefined, { weekday: 'long' })} • Streak protected
                </span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text)]">
                Scheduled Recovery
              </h2>
              <p className="text-sm text-[var(--text-muted)] max-w-lg">
                This weekday is set as a default rest day, so your streak stays safe automatically. Making up a missed session? Train anyway and today will count as a bonus workout.
                {' '}Queued block: <strong className="text-[var(--text)]">{todayBlock.name}</strong>.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
              <Button onClick={handleStartToday}>
                <Play className="h-4.5 w-4.5 fill-current" /> Train Anyway (Count Today)
              </Button>
              <Button variant="secondary" onClick={handleLogUnscheduledRest}>
                <Moon className="h-4 w-4 text-[#38bdf8]" /> Log Rest Day
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="p-5 sm:p-6 relative overflow-hidden border-[rgba(200,241,53,0.24)] bg-gradient-to-br from-[#161c0c] via-[var(--surface)] to-[var(--surface)]">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-3 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="accent">
                  {activeSession ? 'In Progress' : 'Today’s Workout'}
                </Badge>
                <Badge variant="muted">{cycle.completedBlocksLabel}</Badge>
                {cycle.nextDayAfterCurrent && (
                  <span className="text-xs text-[var(--text-dim)]">
                    Next up: <span className="text-[var(--text-muted)] font-medium">{cycle.nextDayAfterCurrent.name}</span>
                  </span>
                )}
              </div>

              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text)]">
                  {activeSession ? activeSession.workout_day_name_snapshot : todayBlock.name}
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                  {todayExercises.length} exercise{todayExercises.length === 1 ? '' : 's'} queued •{' '}
                  {todayExercises.reduce((acc, x) => acc + x.we.target_sets, 0)} prescribed sets
                </p>
              </div>

              {todayExercises.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {todayExercises.slice(0, 4).map(({ we, exercise, progression }) => {
                    const targetW = progression?.current_target_weight_kg ?? progression?.starting_weight_kg;
                    const targetR = progression?.current_target_reps ?? progression?.min_reps ?? 8;
                    return (
                      <div
                        key={we.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--surface-2)]/80 border border-[var(--border)] text-xs"
                      >
                        <span className="font-semibold text-[var(--text)] truncate">{exercise!.name}</span>
                        <span className="text-[var(--accent)] font-semibold tabular-nums shrink-0">
                          {targetW !== null && targetW !== undefined && (targetW > 0 || progression?.starting_weight_kg === 0 || progression?.manual_override)
                            ? formatTargetPattern(targetW, targetR, we.target_sets, unit)
                            : `${we.target_sets} × ${targetR}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {todayExercises.length > 4 && (
                <div className="text-[11px] text-[var(--text-dim)]">
                  +{todayExercises.length - 4} more exercises in this block
                </div>
              )}
            </div>

            <div className="shrink-0">
              <Button size="lg" className="w-full lg:w-auto lg:px-8 h-14 text-base" onClick={handleStartToday}>
                <Play className="h-5 w-5 fill-current" />
                {activeSession ? 'RESUME WORKOUT' : 'START WORKOUT'}
              </Button>
            </div>
          </div>

          {/* Cycle roadmap pills */}
          {cycle.orderedDays.length > 1 && (
            <div className="mt-5 pt-4 border-t border-[var(--border)] flex items-center gap-2 overflow-x-auto pb-1 min-w-0 max-w-full">
              {cycle.orderedDays.map((d, idx) => {
                const isCurrent = d.id === todayBlock.id;
                return (
                  <div
                    key={d.id}
                    ref={isCurrent ? activePillRef : undefined}
                    className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                      isCurrent
                        ? 'bg-[var(--accent)] text-[var(--accent-text)] border-transparent'
                        : d.day_type === 'rest'
                        ? 'bg-[rgba(56,189,248,0.08)] text-[#38bdf8] border-[rgba(56,189,248,0.2)]'
                        : 'bg-[var(--surface-2)] text-[var(--text-muted)] border-[var(--border)]'
                    }`}
                  >
                    <span className="opacity-70">{idx + 1}.</span>
                    <span>{d.name}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Weekly Workouts',
            value: String(weekly.workoutsThisWeek),
            sub: `${totalCompletedSetsAllTime} sets all-time`,
            icon: Calendar,
          },
          {
            label: 'Sets This Week',
            value: String(weekly.setsThisWeek),
            sub: 'Completed working sets',
            icon: CheckCircle2,
          },
          {
            label: 'Weekly Volume',
            value: formatVolume(weekly.volumeThisWeekKg, unit),
            sub:
              weekly.volumeChangePct !== null
                ? `${weekly.volumeChangePct >= 0 ? '+' : ''}${weekly.volumeChangePct}% vs last wk`
                : 'Log next wk to compare',
            icon: TrendingUp,
          },
          {
            label: 'Workout Streak',
            value: `${streak}`,
            sub: streak === 1 ? 'session active' : 'sessions active',
            icon: Flame,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="p-4">
              <div className="flex items-center justify-between text-[var(--text-dim)]">
                <span className="text-[11px] font-bold uppercase tracking-wider">{kpi.label}</span>
                <Icon className="h-4 w-4 text-[var(--accent)]" />
              </div>
              <div className="font-display text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text)] mt-2">
                {kpi.value}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">{kpi.sub}</div>
            </Card>
          );
        })}
      </div>

      {/* Main Grid: Performance Insights + Recent Workouts + PRs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent Workouts */}
        <Card className="p-5 lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[var(--text)]">Recent Workouts</h2>
            <button
              type="button"
              onClick={() => navigate('history')}
              className="text-xs font-semibold text-[var(--accent)] flex items-center gap-0.5 hover:underline cursor-pointer"
            >
              View all <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentWorkouts.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)] py-6 text-center">
              No completed workouts recorded yet. Complete your first session to unlock history and smart progression tracking.
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentWorkouts.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => navigate('history', { sessionId: s.id })}
                  className="w-full p-3.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--border)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-[var(--text)] truncate">
                        {s.workout_day_name_snapshot}
                      </span>
                      {s.workout_type === 'rest' && <Badge variant="info">Rest</Badge>}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5 flex items-center gap-2">
                      <span>{formatRelativeDate(s.completed_at ?? s.started_at)}</span>
                      {s.workout_type === 'workout' && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {formatDurationHuman(s.duration_seconds)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  {s.workout_type === 'workout' && (
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-sm font-bold text-[var(--accent)]">
                        {formatVolume(s.total_volume_kg, unit)}
                      </div>
                      <div className="text-[11px] text-[var(--text-dim)]">{s.total_sets_completed} sets</div>
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </Card>

        {/* Personal Records */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[var(--accent)]" /> Personal Records
            </h2>
            <button
              type="button"
              onClick={() => navigate('analytics')}
              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
            >
              All
            </button>
          </div>
          {recentPrs.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)] py-6 text-center">
              Your PRs will appear here automatically as you log completed workouts.
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentPrs.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => navigate('exercise-detail', { exerciseId: pr.exercise_id })}
                  className="w-full p-3 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--border)] flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text)] truncate">{pr.exerciseName}</div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-dim)]">
                      {pr.record_type.replace('_', ' ')}
                    </div>
                  </div>
                  <Badge variant="accent">
                    {pr.record_type === 'max_reps'
                      ? `${pr.value} reps`
                      : pr.record_type === 'max_volume'
                      ? formatVolume(pr.value, unit)
                      : formatWeight(pr.value, unit)}
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Performance Insights (100% real data-derived) */}
      {preferences?.offline_suggestions_enabled !== false && (
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-[var(--accent)]" /> Performance Insights
          </h2>
          <Badge variant="muted">Live Analysis</Badge>
        </div>

        {insights.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">
            Log at least one or two workouts to unlock data-backed insights on strength progression, volume shifts, PRs, and plateaus. No statistics are ever fabricated.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {insights.map((ins) => (
              <div
                key={ins.id}
                className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text)]">{ins.title}</span>
                  {ins.metric && (
                    <Badge
                      variant={
                        ins.type === 'decline'
                          ? 'danger'
                          : ins.type === 'plateau'
                          ? 'warning'
                          : 'accent'
                      }
                    >
                      {ins.metric}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{ins.message}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
      )}
    </div>
  );
};
