import React, { useMemo, useState } from 'react';
import { ArrowLeft, Sliders, Trophy, TrendingUp, History as HistoryIcon, Target } from 'lucide-react';
import { Card, Button, Badge, EmptyState, Select } from '../components/ui/primitives';
import { ExerciseSettingsModal } from '../components/workout/ExerciseSettingsModal';
import { ExerciseVolumeChart, RepsProgressionChart, WeightProgressionChart } from '../components/analytics/Charts';
import { RankBadge } from '../components/analytics/RankBadge';
import { useAppStore } from '../store/useAppStore';
import { computeExerciseSummaries } from '../lib/analytics-engine';
import { isExerciseSharedAcrossGyms, resolveProgressionGymKey } from '../lib/gym-scope';
import { computeExerciseRank, formatNextRankHint, isRankSupportedExercise } from '../lib/strength-ranks';
import {
  formatDateTime,
  formatSetsInline,
  formatTargetPattern,
  formatVolume,
  formatWeight,
} from '../lib/utils';

export const ExerciseDetailPage: React.FC = () => {
  const {
    selectedExerciseId,
    exercises,
    gyms,
    preferences,
    progressionSettings,
    progressionHistory,
    personalRecords,
    sessions,
    completedExercises,
    completedSets,
    navigate,
  } = useAppStore();

  const unit = preferences?.weight_unit ?? 'kg';
  const [settingsModal, setSettingsModal] = useState<{ open: boolean; tab: 'settings' | 'override' }>({
    open: false,
    tab: 'settings',
  });
  const [selectedGymId, setSelectedGymId] = useState<string>('');

  const exercise = exercises.find((e) => e.id === selectedExerciseId) ?? null;
  const isShared = isExerciseSharedAcrossGyms(exercise?.equipment_type);
  const activeGymId = selectedGymId || preferences?.active_gym_id || gyms[0]?.id || null;
  const gymKey = resolveProgressionGymKey(exercise?.equipment_type, activeGymId);

  const prog =
    progressionSettings.find((p) => p.exercise_id === selectedExerciseId && p.gym_id === gymKey) ?? null;

  const scopedSessions = useMemo(
    () => (isShared || !activeGymId ? sessions : sessions.filter((s) => s.gym_id === activeGymId)),
    [isShared, activeGymId, sessions]
  );

  const scopedPrs = useMemo(
    () => personalRecords.filter((p) => p.exercise_id === selectedExerciseId && p.gym_id === gymKey),
    [personalRecords, selectedExerciseId, gymKey]
  );

  const summary = useMemo(() => {
    if (!selectedExerciseId) return null;
    const all = computeExerciseSummaries(
      { sessions: scopedSessions, completedExercises, completedSets, personalRecords: scopedPrs, exercises },
      'all'
    );
    return all.find((s) => s.exerciseId === selectedExerciseId) ?? null;
  }, [selectedExerciseId, scopedSessions, completedExercises, completedSets, scopedPrs, exercises]);

  const historyTimeline = useMemo(() => {
    if (!selectedExerciseId) return [];
    const sessMap = new Map(scopedSessions.map((s) => [s.id, s]));
    return completedExercises
      .filter((ce) => ce.exercise_id === selectedExerciseId && ce.status !== 'skipped')
      .map((ce) => {
        const s = sessMap.get(ce.session_id);
        if (!s || s.status !== 'completed') return null;
        const sets = completedSets
          .filter((st) => st.completed_exercise_id === ce.id && !st.is_warmup)
          .sort((a, b) => a.set_number - b.set_number);
        if (sets.length === 0) return null;
        return { ce, session: s, sets };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => new Date(b.session.completed_at ?? 0).getTime() - new Date(a.session.completed_at ?? 0).getTime());
  }, [selectedExerciseId, completedExercises, completedSets, scopedSessions]);

  const progEvents = useMemo(
    () =>
      progressionHistory
        .filter((h) => h.exercise_id === selectedExerciseId && h.gym_id === gymKey)
        .sort((a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime()),
    [progressionHistory, selectedExerciseId, gymKey]
  );

  if (!exercise) {
    return (
      <EmptyState
        icon={<HistoryIcon className="h-6 w-6" />}
        title="Exercise not selected"
        description="Pick an exercise from your library or workouts to inspect its progression history."
        action={<Button onClick={() => navigate('library')}>Open Library</Button>}
      />
    );
  }

  const targetW = prog?.current_target_weight_kg ?? prog?.starting_weight_kg;
  const targetR = prog?.current_target_reps ?? prog?.min_reps ?? 8;
  const defaultSets = prog?.default_sets ?? 3;
  const exPrs = scopedPrs;

  const bestWeight = exPrs.filter((p) => p.record_type === 'max_weight').sort((a, b) => b.value - a.value)[0];
  const bestReps = exPrs.filter((p) => p.record_type === 'max_reps').sort((a, b) => b.value - a.value)[0];
  const best1Rm = exPrs.filter((p) => p.record_type === 'estimated_1rm').sort((a, b) => b.value - a.value)[0];
  const bestVol = exPrs.filter((p) => p.record_type === 'max_volume').sort((a, b) => b.value - a.value)[0];

  const exerciseRank =
    preferences?.ranks_enabled !== false &&
    preferences?.bodyweight_kg &&
    isRankSupportedExercise(exercise.id) &&
    best1Rm
      ? computeExerciseRank({
          exerciseId: exercise.id,
          bestWeightKg: bestWeight?.weight_kg ?? bestWeight?.value ?? 0,
          bestReps: bestWeight?.reps ?? 1,
          bodyweightKg: preferences.bodyweight_kg,
          sex: preferences.bodyweight_sex ?? 'male',
          explicitEstimated1RmKg: best1Rm.value,
        })
      : null;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate('library')}
            aria-label="Back to library"
            className="h-10 w-10 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer shrink-0 mt-0.5"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-2xl font-bold text-[var(--text)]">{exercise.name}</h1>
              {exercise.is_custom && <Badge variant="accent">Custom</Badge>}
              <Badge variant={isShared ? 'muted' : 'info'}>
                {isShared ? 'Shared across all gyms' : gyms.find((g) => g.id === activeGymId)?.name ?? 'Per gym'}
              </Badge>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {exercise.primary_muscle_group}
              {exercise.secondary_muscle_groups.length > 0 && ` • ${exercise.secondary_muscle_groups.join(', ')}`}
              {' • '}
              {exercise.equipment_type}
            </p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap shrink-0">
          {!isShared && gyms.length > 1 && (
            <div className="w-36">
              <Select
                value={activeGymId ?? ''}
                onChange={(e) => setSelectedGymId(e.target.value)}
                className="h-9 text-xs py-1.5"
              >
                {gyms.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </Select>
            </div>
          )}
          <Button variant="secondary" size="sm" onClick={() => setSettingsModal({ open: true, tab: 'override' })}>
            <Target className="h-4 w-4" /> Override Target
          </Button>
          <Button variant="outline" size="sm" onClick={() => setSettingsModal({ open: true, tab: 'settings' })}>
            <Sliders className="h-4 w-4" /> Rules
          </Button>
        </div>
      </div>

      {/* Next Workout Target Card */}
      <Card className="p-5 bg-gradient-to-br from-[#161c0c] via-[var(--surface)] to-[var(--surface)] border-[rgba(200,241,53,0.28)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="accent">Next Workout Target</Badge>
              {prog?.manual_override && <Badge variant="warning">Manual Override</Badge>}
              {prog && !prog.enabled && <Badge variant="muted">Auto-Progression Off</Badge>}
            </div>
            <div className="font-display text-2xl font-bold text-[var(--text)] tabular-nums mt-1">
              {targetW !== null && targetW !== undefined
                ? formatTargetPattern(targetW, targetR, defaultSets, unit)
                : `Not started (${defaultSets} sets × ${targetR} reps)`}
            </div>
            <p className="text-xs text-[var(--text-muted)] max-w-xl">
              {prog?.last_recommendation_reason ||
                `Range: ${prog?.min_reps ?? 8}–${prog?.max_reps ?? 12} reps • Step: +${formatWeight(prog?.weight_increment_kg ?? 2.5, unit)} when all prescribed sets hit ${prog?.max_reps ?? 12}.`}
            </p>
          </div>
          {summary && (
            <Badge
              variant={
                summary.status === 'new_pr'
                  ? 'accent'
                  : summary.status === 'improving'
                  ? 'success'
                  : summary.status === 'declining'
                  ? 'danger'
                  : 'info'
              }
            >
              <TrendingUp className="h-3.5 w-3.5" /> {summary.status.replace('_', ' ').toUpperCase()}
            </Badge>
          )}
        </div>
      </Card>

      {/* Strength Rank Badge Card (standardized free-weight & bodyweight lifts) */}
      {exerciseRank && (
        <Card className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 border-[rgba(200,241,53,0.22)]">
          <div className="flex items-center gap-3.5 flex-1 min-w-0">
            <RankBadge tier={exerciseRank.tier} size="md" />
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-display text-lg font-bold" style={{ color: exerciseRank.tier.accentHex }}>
                  {exerciseRank.tier.name}
                </span>
                <Badge variant="muted">{exerciseRank.topPercentLabel}</Badge>
              </div>
              <div className="text-xs text-[var(--text-muted)] tabular-nums">
                Est. 1RM {formatWeight(exerciseRank.estimated1RmKg, unit)} ({exerciseRank.bwRatio}× BW) • ~{exerciseRank.percentile}th percentile vs. trained lifters
              </div>
              <div className="text-[11px] text-[var(--text-dim)]">{formatNextRankHint(exerciseRank, unit)}</div>
            </div>
          </div>
          <div className="sm:w-44 space-y-1 shrink-0">
            <div className="flex justify-between text-[10px] text-[var(--text-dim)]">
              <span>{exerciseRank.nextTier ? exerciseRank.nextTier.name : 'Max'}</span>
              <span className="tabular-nums font-bold">{exerciseRank.progressToNextPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${exerciseRank.progressToNextPct}%`,
                  backgroundColor: exerciseRank.tier.accentHex,
                }}
              />
            </div>
          </div>
        </Card>
      )}

      {/* Personal Bests Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Highest Weight', val: bestWeight ? formatWeight(bestWeight.value, unit) : '—' },
          { label: 'Highest Reps', val: bestReps ? `${bestReps.value} reps` : '—' },
          { label: 'Est. 1RM', val: best1Rm ? formatWeight(best1Rm.value, unit) : '—' },
          { label: 'Best Volume', val: bestVol ? formatVolume(bestVol.value, unit) : '—' },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <div className="flex items-center justify-between text-[var(--text-dim)]">
              <span className="text-[10px] font-bold uppercase tracking-wider">{item.label}</span>
              <Trophy className="h-3.5 w-3.5 text-[var(--accent)]" />
            </div>
            <div className="font-display text-xl font-bold tabular-nums text-[var(--text)] mt-1.5">
              {item.val}
            </div>
          </Card>
        ))}
      </div>

      {/* Instructions & image if provided */}
      {(exercise.description || exercise.instructions || exercise.image_url) && (
        <Card className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          {exercise.image_url && (
            <img
              src={exercise.image_url}
              alt={exercise.name}
              className="w-full h-40 object-cover rounded-xl border border-[var(--border)]"
            />
          )}
          <div className={exercise.image_url ? 'md:col-span-2 space-y-2' : 'md:col-span-3 space-y-2'}>
            {exercise.description && <p className="text-sm text-[var(--text)]">{exercise.description}</p>}
            {exercise.instructions && (
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{exercise.instructions}</p>
            )}
          </div>
        </Card>
      )}

      {/* Progression Charts */}
      {summary && summary.points.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[var(--text)]">Weight & Est. 1RM Progression</h2>
            <WeightProgressionChart data={summary.points} unit={unit} />
          </Card>
          <Card className="p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[var(--text)]">Total Reps per Session</h2>
            <RepsProgressionChart data={summary.points} />
          </Card>
          <Card className="p-5 space-y-3 lg:col-span-2">
            <h2 className="font-display text-base font-bold text-[var(--text)]">Exercise Volume History</h2>
            <ExerciseVolumeChart data={summary.points} unit={unit} />
          </Card>
        </div>
      )}

      {/* Progression Engine Decision Log */}
      {progEvents.length > 0 && (
        <Card className="p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-[var(--text)]">Progression History Log</h2>
          <div className="space-y-2">
            {progEvents.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        ev.outcome === 'weight_increase'
                          ? 'accent'
                          : ev.outcome === 'rep_increase'
                          ? 'success'
                          : ev.outcome === 'hold'
                          ? 'warning'
                          : 'info'
                      }
                    >
                      {ev.outcome.replace('_', ' ')}
                    </Badge>
                    {ev.cycle_completed && <Badge variant="accent">Cycle Complete</Badge>}
                  </div>
                  <span className="text-[11px] text-[var(--text-dim)]">{formatDateTime(ev.recorded_at)}</span>
                </div>
                <div className="text-xs font-semibold text-[var(--text)] tabular-nums">
                  Recommended: {formatTargetPattern(ev.next_recommended_weight_kg, ev.next_recommended_reps, ev.prescribed_sets, unit)}
                </div>
                <p className="text-xs text-[var(--text-muted)]">{ev.reason}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Recorded Sessions Table */}
      <Card className="p-5 space-y-3">
        <h2 className="font-display text-base font-bold text-[var(--text)]">Previous Sessions</h2>
        {historyTimeline.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)] py-4">
            No completed sessions recorded for {exercise.name} yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {historyTimeline.map(({ ce, session, sets }) => {
              const vol = sets
                .filter((s) => s.is_completed && !s.is_skipped)
                .reduce((acc, s) => acc + s.weight_kg * s.reps, 0);
              return (
                <button
                  key={ce.id}
                  type="button"
                  onClick={() => navigate('history', { sessionId: session.id })}
                  className="w-full p-3.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div>
                    <div className="font-semibold text-sm text-[var(--text)] tabular-nums">
                      {formatSetsInline(sets, unit)}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      {formatDateTime(session.completed_at ?? session.started_at)} • {session.workout_day_name_snapshot}
                    </div>
                  </div>
                  <div className="text-xs font-bold text-[var(--accent)] tabular-nums shrink-0">
                    {formatVolume(vol, unit)}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      <ExerciseSettingsModal
        open={settingsModal.open}
        onClose={() => setSettingsModal((s) => ({ ...s, open: false }))}
        exerciseId={exercise.id}
        exerciseName={exercise.name}
        gymId={activeGymId}
        initialTab={settingsModal.tab}
      />
    </div>
  );
};
