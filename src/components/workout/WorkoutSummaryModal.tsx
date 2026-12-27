import React from 'react';
import { Trophy, TrendingUp, Minus, ArrowRight, CheckCircle2, Flame } from 'lucide-react';
import type { WeightUnit, WorkoutCompletionResult } from '../../types/domain';
import { Modal, Button, Badge, Card } from '../ui/primitives';
import { formatDurationHuman, formatTargetPattern, formatVolume, formatWeight } from '../../lib/utils';

const PR_LABELS: Record<string, string> = {
  max_weight: 'Max Weight',
  max_reps: 'Max Reps',
  estimated_1rm: 'Est. 1RM',
  max_volume: 'Exercise Volume',
};

export const WorkoutSummaryModal: React.FC<{
  result: WorkoutCompletionResult | null;
  unit: WeightUnit;
  onClose: () => void;
}> = ({ result, unit, onClose }) => {
  if (!result) return null;
  const { session, newPersonalRecords, progressionResults, exerciseComparisons, nextDay } = result;

  return (
    <Modal
      open={Boolean(result)}
      onClose={onClose}
      title="Workout Complete"
      description={`${session.workout_day_name_snapshot} • ${session.template_name_snapshot}`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        {/* Hero KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {[
            { label: 'Duration', value: formatDurationHuman(session.duration_seconds) },
            { label: 'Volume', value: formatVolume(session.total_volume_kg, unit) },
            { label: 'Sets Done', value: String(session.total_sets_completed) },
            { label: 'Total Reps', value: String(session.total_reps_completed) },
            { label: 'Exercises', value: String(session.total_exercises) },
            { label: 'New PRs', value: String(newPersonalRecords.length) },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3 text-center"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
                {stat.label}
              </div>
              <div className="font-display text-xl font-bold tabular-nums text-[var(--text)] mt-0.5">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* New Personal Records */}
        {newPersonalRecords.length > 0 && (
          <Card className="p-4 bg-[var(--accent-soft)] border-[rgba(200,241,53,0.3)] space-y-2.5">
            <div className="flex items-center gap-2 font-display font-bold text-sm text-[var(--accent)]">
              <Trophy className="h-4.5 w-4.5" /> New Personal Records Achieved
            </div>
            <div className="space-y-1.5">
              {newPersonalRecords.map((pr) => (
                <div key={pr.id} className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text)]">
                    {pr.exercise_name} <span className="text-[var(--text-muted)]">• {PR_LABELS[pr.record_type]}</span>
                  </span>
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
          </Card>
        )}

        {/* Next Workout Recommendations */}
        {progressionResults.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-[var(--accent)]" /> Next Workout Recommendations
            </h3>
            <div className="space-y-2">
              {progressionResults.map((pr) => {
                const variant =
                  pr.outcome === 'weight_increase'
                    ? 'accent'
                    : pr.outcome === 'rep_increase'
                    ? 'success'
                    : pr.outcome === 'hold'
                    ? 'warning'
                    : 'default';
                return (
                  <div
                    key={pr.exercise_id}
                    className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[var(--text)]">{pr.exercise_name}</span>
                      <Badge variant={variant}>
                        {pr.outcome === 'weight_increase' ? (
                          <><TrendingUp className="h-3 w-3" /> Weight Up!</>
                        ) : pr.outcome === 'rep_increase' ? (
                          <><TrendingUp className="h-3 w-3" /> +1 Rep</>
                        ) : (
                          <><Minus className="h-3 w-3" /> Repeat</>
                        )}
                      </Badge>
                    </div>
                    <div className="text-xs font-bold text-[var(--accent)] tabular-nums">
                      Next: {formatTargetPattern(pr.next_weight_kg, pr.next_reps, pr.prescribed_sets, unit)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">{pr.reason}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Comparison vs previous workout */}
        {exerciseComparisons.some((c) => c.previous_volume_kg !== null) && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              vs. Previous Session
            </h3>
            <div className="space-y-1.5">
              {exerciseComparisons
                .filter((c) => c.previous_volume_kg !== null)
                .map((c) => {
                  const volDiff = c.current_volume_kg - (c.previous_volume_kg ?? 0);
                  return (
                    <div
                      key={c.exercise_id}
                      className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-xl bg-[var(--surface-2)]"
                    >
                      <span className="font-medium text-[var(--text)] truncate">{c.exercise_name}</span>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        {c.rep_delta !== null && c.rep_delta !== 0 && (
                          <span className={c.rep_delta > 0 ? 'text-[#4ade80] font-semibold' : 'text-[#f87171] font-semibold'}>
                            {c.rep_delta > 0 ? `+${c.rep_delta}` : c.rep_delta} reps
                          </span>
                        )}
                        <span className={volDiff >= 0 ? 'text-[var(--accent)] font-semibold' : 'text-[var(--text-muted)]'}>
                          {volDiff >= 0 ? '+' : ''}{formatVolume(volDiff, unit)}
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* Next Block in Cycle */}
        {nextDay && (
          <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
                Up Next in Your Cycle
              </div>
              <div className="font-display text-sm font-bold text-[var(--text)]">
                {nextDay.name} {nextDay.day_type === 'rest' ? '(Rest Day)' : ''}
              </div>
            </div>
            <ArrowRight className="h-4.5 w-4.5 text-[var(--accent)]" />
          </div>
        )}

        <Button className="w-full" size="lg" onClick={onClose}>
          <CheckCircle2 className="h-5 w-5" /> Done
        </Button>
      </div>
    </Modal>
  );
};
