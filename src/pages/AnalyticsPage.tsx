import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Trophy,
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
} from 'lucide-react';
import { Card, Select, Badge, EmptyState, Button } from '../components/ui/primitives';
import {
  ConsistencyChart,
  ExerciseVolumeChart,
  RepsProgressionChart,
  WeeklyVolumeChart,
  WeightProgressionChart,
} from '../components/analytics/Charts';
import { useAppStore } from '../store/useAppStore';
import {
  computeExerciseSummaries,
  computeMonthlyConsistency,
  computeWeeklyVolumeSeries,
  generateSmartInsights,
} from '../lib/analytics-engine';
import { formatVolume, formatWeight } from '../lib/utils';

export const AnalyticsPage: React.FC = () => {
  const {
    preferences,
    gyms,
    sessions,
    completedExercises,
    completedSets,
    personalRecords,
    exercises,
    navigate,
  } = useAppStore();

  const unit = preferences?.weight_unit ?? 'kg';
  const [range, setRange] = useState<'all' | '30' | '90' | '180'>('all');
  const [gymFilter, setGymFilter] = useState<string>('all');
  const rangeVal: number | 'all' = range === 'all' ? 'all' : Number(range);

  const filteredSessions = useMemo(
    () => (gymFilter === 'all' ? sessions : sessions.filter((s) => s.gym_id === gymFilter)),
    [sessions, gymFilter]
  );

  const filteredPrs = useMemo(
    () =>
      gymFilter === 'all'
        ? personalRecords
        : personalRecords.filter((pr) => pr.gym_id === gymFilter || pr.gym_id === '__shared__'),
    [personalRecords, gymFilter]
  );

  const bundle = useMemo(
    () => ({ sessions: filteredSessions, completedExercises, completedSets, personalRecords: filteredPrs, exercises }),
    [filteredSessions, completedExercises, completedSets, filteredPrs, exercises]
  );

  const summaries = useMemo(() => computeExerciseSummaries(bundle, rangeVal), [bundle, rangeVal]);
  const weeklySeries = useMemo(() => computeWeeklyVolumeSeries(filteredSessions, 8), [filteredSessions]);
  const consistency = useMemo(() => computeMonthlyConsistency(filteredSessions, 6), [filteredSessions]);
  const insights = useMemo(() => generateSmartInsights(bundle, unit), [bundle, unit]);

  const [selectedExId, setSelectedExId] = useState<string>('');
  const activeSummary =
    summaries.find((s) => s.exerciseId === selectedExId) ?? summaries[0] ?? null;

  const hasWorkouts = sessions.some((s) => s.status === 'completed' && s.workout_type === 'workout');

  const prRows = useMemo(() => {
    const exMap = new Map(exercises.map((e) => [e.id, e.name]));
    const bestByKey = new Map<string, (typeof filteredPrs)[number]>();
    for (const pr of filteredPrs) {
      const k = `${pr.gym_id}:${pr.exercise_id}:${pr.record_type}`;
      const existing = bestByKey.get(k);
      if (!existing || pr.value > existing.value) {
        bestByKey.set(k, pr);
      }
    }
    return Array.from(bestByKey.values())
      .map((pr) => ({ ...pr, exerciseName: exMap.get(pr.exercise_id) ?? 'Exercise' }))
      .sort((a, b) => new Date(b.achieved_at).getTime() - new Date(a.achieved_at).getTime());
  }, [filteredPrs, exercises]);

  if (!hasWorkouts) {
    return (
      <div className="space-y-6 animate-fade-up">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
            Analytics
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            Real performance intelligence calculated from your recorded workouts
          </p>
        </div>
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" />}
          title="No analytics data yet"
          description="SMART GYM never displays fabricated charts or statistics. Complete your first workout to populate real weight, rep, volume, and consistency charts."
          action={<Button onClick={() => navigate('home')}>Start Your First Workout</Button>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
            Analytics
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            Calculated exclusively from saved workout sessions
          </p>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          {gyms.length > 1 && (
            <div className="flex-1 sm:w-44">
              <Select value={gymFilter} onChange={(e) => setGymFilter(e.target.value)}>
                <option value="all">All Gyms</option>
                {gyms.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </Select>
            </div>
          )}
          <div className="flex-1 sm:w-40">
            <Select value={range} onChange={(e) => setRange(e.target.value as 'all' | '30' | '90' | '180')}>
              <option value="all">All Time</option>
              <option value="30">Last 30 Days</option>
              <option value="90">Last 90 Days</option>
              <option value="180">Last 180 Days</option>
            </Select>
          </div>
        </div>
      </div>

      {/* Real Insights */}
      {insights.length > 0 && (
        <Card className="p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-[var(--accent)]" /> Intelligence Insights
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {insights.map((ins) => (
              <div key={ins.id} className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text)]">{ins.title}</span>
                  {ins.metric && (
                    <Badge variant={ins.type === 'decline' ? 'danger' : ins.type === 'plateau' ? 'warning' : 'accent'}>
                      {ins.metric}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{ins.message}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Exercise-specific deep dive */}
      {activeSummary && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[var(--text)]">Exercise Progression</h2>
            <div className="w-full sm:w-72">
              <Select
                value={activeSummary.exerciseId}
                onChange={(e) => setSelectedExId(e.target.value)}
              >
                {summaries.map((s) => (
                  <option key={s.exerciseId} value={s.exerciseId}>
                    {s.exerciseName} ({s.sessionCount} sessions)
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className="p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">Status</div>
              <div className="mt-2">
                <Badge
                  variant={
                    activeSummary.status === 'new_pr'
                      ? 'accent'
                      : activeSummary.status === 'improving'
                      ? 'success'
                      : activeSummary.status === 'declining'
                      ? 'danger'
                      : 'info'
                  }
                >
                  {activeSummary.status === 'new_pr' && <Trophy className="h-3 w-3" />}
                  {activeSummary.status === 'improving' && <TrendingUp className="h-3 w-3" />}
                  {activeSummary.status === 'declining' && <TrendingDown className="h-3 w-3" />}
                  {activeSummary.status === 'maintaining' && <Minus className="h-3 w-3" />}
                  {activeSummary.status.replace('_', ' ')}
                </Badge>
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">Best Weight</div>
              <div className="font-display text-xl font-bold tabular-nums text-[var(--text)] mt-1">
                {formatWeight(activeSummary.bestWeightKg, unit)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">Est. 1RM</div>
              <div className="font-display text-xl font-bold tabular-nums text-[var(--accent)] mt-1">
                {formatWeight(activeSummary.bestEstimated1RmKg, unit)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">Total Volume</div>
              <div className="font-display text-xl font-bold tabular-nums text-[var(--text)] mt-1">
                {formatVolume(activeSummary.totalVolumeKg, unit)}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5 space-y-2">
              <h3 className="font-display text-sm font-bold text-[var(--text)]">Weight Progression</h3>
              <WeightProgressionChart data={activeSummary.points} unit={unit} />
            </Card>
            <Card className="p-5 space-y-2">
              <h3 className="font-display text-sm font-bold text-[var(--text)]">Reps Achieved</h3>
              <RepsProgressionChart data={activeSummary.points} />
            </Card>
            <Card className="p-5 space-y-2 lg:col-span-2">
              <h3 className="font-display text-sm font-bold text-[var(--text)]">Exercise Session Volume</h3>
              <ExerciseVolumeChart data={activeSummary.points} unit={unit} />
            </Card>
          </div>
        </div>
      )}

      {/* Overall Volume & Monthly Consistency */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-2">
          <h3 className="font-display text-base font-bold text-[var(--text)]">Weekly Training Volume (8 Weeks)</h3>
          <WeeklyVolumeChart data={weeklySeries} unit={unit} />
        </Card>
        <Card className="p-5 space-y-2">
          <h3 className="font-display text-base font-bold text-[var(--text)]">Monthly Workout Consistency</h3>
          <ConsistencyChart data={consistency} />
        </Card>
      </div>

      {/* Exercise Trend Directory */}
      <Card className="p-5 space-y-3">
        <h3 className="font-display text-base font-bold text-[var(--text)]">Performance Status by Exercise</h3>
        <div className="space-y-2">
          {summaries.map((s) => (
            <button
              key={s.exerciseId}
              type="button"
              onClick={() => navigate('exercise-detail', { exerciseId: s.exerciseId })}
              className="w-full p-3.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--border)] flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="font-semibold text-sm text-[var(--text)] truncate">{s.exerciseName}</div>
                <div className="text-xs text-[var(--text-muted)] tabular-nums">
                  {s.muscleGroup} • {s.sessionCount} sessions • Best {formatWeight(s.bestWeightKg, unit)}
                </div>
              </div>
              <Badge
                variant={
                  s.status === 'new_pr'
                    ? 'accent'
                    : s.status === 'improving'
                    ? 'success'
                    : s.status === 'declining'
                    ? 'danger'
                    : 'muted'
                }
              >
                {s.status.replace('_', ' ')}
              </Badge>
            </button>
          ))}
        </div>
      </Card>

      {/* Personal Records Board */}
      <Card className="p-5 space-y-3">
        <h3 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
          <Trophy className="h-4.5 w-4.5 text-[var(--accent)]" /> All-Time Personal Records
        </h3>
        {prRows.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">No personal records yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {prRows.slice(0, 12).map((pr) => (
              <div
                key={pr.id}
                className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3 flex items-center justify-between gap-2"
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
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
