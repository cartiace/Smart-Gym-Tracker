import React, { useState } from 'react';
import {
  Check,
  Plus,
  Trash2,
  Copy,
  SkipForward,
  Sliders,
  ArrowUp,
  ArrowDown,
  StickyNote,
  History as HistoryIcon,
  TrendingUp,
  Minus,
  MoreVertical,
  ArrowLeftRight,
  RotateCcw,
  Pin,
  ChevronDown,
  ChevronUp,
  Sparkles,
  AlertTriangle,
  Loader2,
  Flame,
  X,
} from 'lucide-react';
import type {
  CompletedExercise,
  CompletedSet,
  ProgressionSettings,
  TrainingGoal,
  WeightUnit,
} from '../../types/domain';
import type { AiExerciseSuggestion } from '../../lib/ai-coach';
import { Card, Badge } from '../ui/primitives';
import {
  buildLiveProgressionPreview,
  DEFAULT_PROGRESSION_CONFIG,
  type PlateauInfo,
} from '../../lib/progression-engine';
import { getTrainingGoalPreset, nextSetEffort, SET_EFFORT_OPTIONS } from '../../lib/training-goals';
import { isExerciseSharedAcrossGyms } from '../../lib/gym-scope';
import {
  cn,
  compareSetWithPrevious,
  displayToKg,
  formatRelativeDate,
  formatSetsInline,
  formatShortDate,
  formatVolume,
  formatWeight,
  kgToDisplay,
  roundWeight,
  summarizePreviousSets,
} from '../../lib/utils';

export interface RecentExerciseSession {
  sessionId: string;
  recordedAt: string;
  workoutDayName: string;
  sets: Array<{
    set_number: number;
    weight_kg: number;
    reps: number;
    is_completed: boolean;
    is_skipped: boolean;
  }>;
}

interface ExerciseCardProps {
  exercise: CompletedExercise & { sets: CompletedSet[] };
  index: number;
  totalExercises: number;
  progression: ProgressionSettings | undefined;
  effectiveGoal?: TrainingGoal;
  plateauInfo?: PlateauInfo | null;
  offlineSuggestionsEnabled?: boolean;
  aiCoachEnabled?: boolean;
  aiSuggestion?: AiExerciseSuggestion | null;
  aiLoading?: boolean;
  aiError?: string | null;
  recentSessions?: RecentExerciseSession[];
  gymName?: string;
  showGymScopeBadge?: boolean;
  unit: WeightUnit;
  onUpdateSet: (setId: string, patch: Partial<Pick<CompletedSet, 'weight_kg' | 'reps' | 'is_completed' | 'is_skipped' | 'effort'>>) => void;
  onAddSet: (completedExerciseId: string) => void;
  onRemoveSet: (setId: string) => void;
  onGenerateWarmups?: (completedExerciseId: string, workingWeightKg: number) => void;
  onClearWarmups?: (completedExerciseId: string) => void;
  onCopyPreviousSet: (set: CompletedSet, prevSet: Pick<CompletedSet, 'weight_kg' | 'reps'>) => void;
  onUpdateNotes: (completedExerciseId: string, notes: string) => void;
  onToggleSkipExercise: (completedExerciseId: string, currentlySkipped: boolean) => void;
  onSwapExercise: (exercise: CompletedExercise & { sets: CompletedSet[] }) => void;
  onRevertSwap: (completedExerciseId: string) => void;
  onMakeSwapPermanent: (completedExerciseId: string) => void;
  onRemoveExercise: (completedExerciseId: string) => void;
  onAskAi?: (exercise: CompletedExercise & { sets: CompletedSet[] }) => void;
  onApplyAiSuggestion?: (completedExerciseId: string, suggestion: AiExerciseSuggestion) => void;
  onDismissAiSuggestion?: (completedExerciseId: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onOpenSettings: (exerciseId: string, name: string, tab?: 'settings' | 'override') => void;
  onOpenHistory: (exerciseId: string) => void;
}

export const ExerciseCard: React.FC<ExerciseCardProps> = ({
  exercise,
  index,
  totalExercises,
  progression,
  effectiveGoal = 'hypertrophy',
  plateauInfo = null,
  offlineSuggestionsEnabled = true,
  aiCoachEnabled = false,
  aiSuggestion = null,
  aiLoading = false,
  aiError = null,
  recentSessions = [],
  gymName,
  showGymScopeBadge = false,
  unit,
  onUpdateSet,
  onAddSet,
  onRemoveSet,
  onGenerateWarmups,
  onClearWarmups,
  onCopyPreviousSet,
  onUpdateNotes,
  onToggleSkipExercise,
  onSwapExercise,
  onRevertSwap,
  onMakeSwapPermanent,
  onRemoveExercise,
  onAskAi,
  onApplyAiSuggestion,
  onDismissAiSuggestion,
  onMoveUp,
  onMoveDown,
  onOpenSettings,
  onOpenHistory,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(Boolean(exercise.notes));
  const [noteDraft, setNoteDraft] = useState(exercise.notes);
  const [recentOpen, setRecentOpen] = useState(false);

  const isSkipped = exercise.status === 'skipped';

  const rawTargetW =
    progression?.current_target_weight_kg ?? exercise.target_weight_kg_snapshot ?? null;
  const isUnestablishedFirstTime =
    !progression?.manual_override &&
    !exercise.previous_summary_snapshot &&
    (progression?.starting_weight_kg === null || progression?.starting_weight_kg === undefined) &&
    (rawTargetW === null || rawTargetW === 0);

  const goalPreset = getTrainingGoalPreset(effectiveGoal);
  const effectiveProg = {
    enabled: progression?.enabled ?? DEFAULT_PROGRESSION_CONFIG.enabled,
    training_goal: effectiveGoal,
    min_reps: progression?.min_reps ?? DEFAULT_PROGRESSION_CONFIG.min_reps,
    max_reps: progression?.max_reps ?? DEFAULT_PROGRESSION_CONFIG.max_reps,
    weight_increment_kg: progression?.weight_increment_kg ?? DEFAULT_PROGRESSION_CONFIG.weight_increment_kg,
    current_target_weight_kg: isUnestablishedFirstTime ? null : rawTargetW,
    current_target_reps:
      progression?.current_target_reps ?? exercise.target_reps_snapshot ?? DEFAULT_PROGRESSION_CONFIG.min_reps,
    manual_override: progression?.manual_override ?? false,
    manual_override_reason: progression?.manual_override_reason ?? null,
  };

  const preview = buildLiveProgressionPreview(
    effectiveProg,
    exercise.prescribed_sets_count,
    exercise.sets.map((s) => ({
      setNumber: s.set_number,
      weightKg: s.weight_kg,
      reps: s.reps,
      isCompleted: s.is_completed,
      isSkipped: s.is_skipped,
      isWarmup: s.is_warmup,
      effort: s.effort ?? null,
    })),
    unit
  );

  const previousSets = exercise.previous_summary_snapshot?.sets ?? [];
  const previousText = previousSets.length > 0 ? formatSetsInline(previousSets, unit) : 'First time logged';
  const previousSummary = previousSets.length > 0 ? summarizePreviousSets(previousSets) : null;
  const previousBySetNumber = new Map(previousSets.map((s) => [s.set_number, s]));
  const previousDateLabel = exercise.previous_summary_snapshot?.recorded_at
    ? formatRelativeDate(exercise.previous_summary_snapshot.recorded_at)
    : null;
  const visibleRecentSessions = recentSessions.slice(0, 3);

  const badgeVariant =
    preview.status === 'weight_up'
      ? 'accent'
      : preview.status === 'rep_up' || preview.status === 'on_track'
      ? 'success'
      : preview.status === 'missed' || preview.status === 'hold'
      ? 'warning'
      : 'default';

  const statusIcon =
    preview.status === 'weight_up' || preview.status === 'rep_up' || preview.status === 'on_track' ? (
      <TrendingUp className="h-3.5 w-3.5" />
    ) : (
      <Minus className="h-3.5 w-3.5" />
    );

  return (
    <Card
      className={cn(
        'overflow-hidden transition-all',
        isSkipped && 'opacity-60 border-dashed'
      )}
    >
      {/* Header */}
      <div className="p-4 pb-3 border-b border-[var(--border)]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => onOpenHistory(exercise.exercise_id)}
                className="font-display text-base sm:text-lg font-bold text-[var(--text)] hover:text-[var(--accent)] transition-colors text-left cursor-pointer"
              >
                {exercise.exercise_name_snapshot}
              </button>
              {isSkipped && <Badge variant="muted">Skipped</Badge>}
              {effectiveProg.manual_override && <Badge variant="warning">Override</Badge>}
              {showGymScopeBadge && (
                <Badge variant={isExerciseSharedAcrossGyms(exercise.equipment_type_snapshot) ? 'muted' : 'info'}>
                  {isExerciseSharedAcrossGyms(exercise.equipment_type_snapshot) ? 'Shared' : gymName || 'This Gym'}
                </Badge>
              )}
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5 flex items-center gap-2 flex-wrap">
              <span>{exercise.primary_muscle_group_snapshot}</span>
              <span>•</span>
              <span>{exercise.equipment_type_snapshot}</span>
              <span>•</span>
              <span>{exercise.prescribed_sets_count} prescribed sets</span>
            </div>
            {exercise.replaced_exercise_name_snapshot && (
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                <Badge variant="accent">
                  <ArrowLeftRight className="h-3 w-3" />
                  Swapped from {exercise.replaced_exercise_name_snapshot}
                </Badge>
                <button
                  type="button"
                  onClick={() => onMakeSwapPermanent(exercise.id)}
                  className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  <Pin className="h-3 w-3" /> Make Permanent
                </button>
                <button
                  type="button"
                  onClick={() => onRevertSwap(exercise.id)}
                  className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)] hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  <RotateCcw className="h-3 w-3" /> Revert
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 relative">
            <button
              type="button"
              onClick={() => onSwapExercise(exercise)}
              title="Swap exercise"
              aria-label="Swap exercise"
              className="h-9 w-9 rounded-xl text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--surface-2)] flex items-center justify-center cursor-pointer"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onOpenSettings(exercise.exercise_id, exercise.exercise_name_snapshot, 'settings')}
              title="Progression rules"
              aria-label="Progression rules"
              className="h-9 w-9 rounded-xl text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] flex items-center justify-center cursor-pointer"
            >
              <Sliders className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Exercise options"
              className="h-9 w-9 rounded-xl text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] flex items-center justify-center cursor-pointer"
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-10 z-20 w-56 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] shadow-2xl p-1.5 text-sm">
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onSwapExercise(exercise); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--text)] text-xs font-semibold cursor-pointer"
                  >
                    <ArrowLeftRight className="h-4 w-4 text-[var(--accent)]" /> Swap Exercise
                  </button>
                  {exercise.replaced_exercise_name_snapshot && (
                    <>
                      <button
                        type="button"
                        onClick={() => { setMenuOpen(false); onMakeSwapPermanent(exercise.id); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--text)] text-xs font-semibold cursor-pointer"
                      >
                        <Pin className="h-4 w-4 text-[var(--accent)]" /> Update Split Permanently
                      </button>
                      <button
                        type="button"
                        onClick={() => { setMenuOpen(false); onRevertSwap(exercise.id); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--text)] text-xs font-semibold cursor-pointer"
                      >
                        <RotateCcw className="h-4 w-4 text-[var(--warning)]" /> Revert to {exercise.replaced_exercise_name_snapshot}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onOpenHistory(exercise.exercise_id); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--text)] text-xs font-semibold cursor-pointer"
                  >
                    <HistoryIcon className="h-4 w-4 text-[var(--accent)]" /> View History
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onOpenSettings(exercise.exercise_id, exercise.exercise_name_snapshot, 'override'); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--text)] text-xs font-semibold cursor-pointer"
                  >
                    <Sliders className="h-4 w-4 text-[var(--info)]" /> Override Next Target
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setNotesOpen((v) => !v); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--text)] text-xs font-semibold cursor-pointer"
                  >
                    <StickyNote className="h-4 w-4 text-[var(--warning)]" /> {notesOpen ? 'Hide Notes' : 'Add Note'}
                  </button>
                  {index > 0 && (
                    <button
                      type="button"
                      onClick={() => { setMenuOpen(false); onMoveUp(); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--text)] text-xs font-semibold cursor-pointer"
                    >
                      <ArrowUp className="h-4 w-4" /> Move Up
                    </button>
                  )}
                  {index < totalExercises - 1 && (
                    <button
                      type="button"
                      onClick={() => { setMenuOpen(false); onMoveDown(); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--text)] text-xs font-semibold cursor-pointer"
                    >
                      <ArrowDown className="h-4 w-4" /> Move Down
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onToggleSkipExercise(exercise.id, isSkipped); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--text)] text-xs font-semibold cursor-pointer"
                  >
                    <SkipForward className="h-4 w-4" /> {isSkipped ? 'Unskip Exercise' : 'Skip Exercise'}
                  </button>
                  <div className="my-1 border-t border-[var(--border)]" />
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onRemoveExercise(exercise.id); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[rgba(239,68,68,0.12)] text-[#f87171] text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" /> Remove Exercise
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Previous / Current Target / Next Recommendation Strip */}
        <div className="mt-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3 space-y-2">
          <div className={cn('grid gap-2.5 text-xs', offlineSuggestionsEnabled ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
            <div className="space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
                  Previous Performance
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {visibleRecentSessions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setRecentOpen((v) => !v)}
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
                    >
                      Last {visibleRecentSessions.length}
                      {recentOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                  )}
                  {!offlineSuggestionsEnabled && aiCoachEnabled && onAskAi && (
                    <button
                      type="button"
                      onClick={() => onAskAi(exercise)}
                      disabled={aiLoading}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--info)] hover:underline cursor-pointer disabled:opacity-50"
                    >
                      {aiLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                      Ask AI
                    </button>
                  )}
                </div>
              </div>
              <div className="font-semibold text-[var(--text)] tabular-nums">{previousText}</div>
              {previousSummary && (
                <div className="text-[11px] text-[var(--text-muted)] tabular-nums flex items-center gap-1.5 flex-wrap">
                  <span>
                    {previousSummary.setsLabel}
                    {previousSummary.completedSets !== exercise.prescribed_sets_count
                      ? ` (${exercise.prescribed_sets_count} today)`
                      : ''}
                  </span>
                  <span>•</span>
                  <span>{previousSummary.totalReps} reps</span>
                  {previousDateLabel && (
                    <>
                      <span>•</span>
                      <span>{previousDateLabel}</span>
                    </>
                  )}
                </div>
              )}
            </div>
            {offlineSuggestionsEnabled && (
              <div className="flex items-center justify-between sm:block gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
                    Current Target
                  </span>
                  <Badge variant="muted" className="text-[9px] px-1.5 py-0">
                    {goalPreset.shortLabel}
                  </Badge>
                </div>
                <span className="font-semibold text-[var(--accent)] tabular-nums">
                  {preview.currentTargetLabel}
                </span>
              </div>
            )}
          </div>

          {recentOpen && visibleRecentSessions.length > 1 && (
            <div className="pt-2 border-t border-[var(--border)] space-y-1.5">
              {visibleRecentSessions.map((rs) => {
                const rsSummary = summarizePreviousSets(rs.sets);
                return (
                  <div
                    key={rs.sessionId}
                    className="rounded-lg bg-[var(--surface)] border border-[var(--border)] px-2.5 py-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[var(--text-dim)]">
                      <span className="truncate">
                        {formatRelativeDate(rs.recordedAt)} • {formatShortDate(rs.recordedAt)} • {rs.workoutDayName}
                      </span>
                      <span className="tabular-nums shrink-0 font-semibold text-[var(--text-muted)]">
                        {formatVolume(rsSummary.totalVolumeKg, unit)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-semibold text-[var(--text)] tabular-nums">
                        {formatSetsInline(rs.sets, unit)}
                      </span>
                      <span className="text-[var(--text-muted)] tabular-nums shrink-0">
                        {rsSummary.setsLabel} • {rsSummary.totalReps} reps
                      </span>
                    </div>
                  </div>
                );
              })}
              {recentSessions.length > 3 && (
                <button
                  type="button"
                  onClick={() => onOpenHistory(exercise.exercise_id)}
                  className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  View all {recentSessions.length} sessions →
                </button>
              )}
            </div>
          )}

          {offlineSuggestionsEnabled && (
            <div className="pt-2 border-t border-[var(--border)] flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant={badgeVariant}>
                    {statusIcon}
                    {preview.headline}
                  </Badge>
                  {plateauInfo?.isPlateau && (
                    <Badge variant="warning">
                      <AlertTriangle className="h-3 w-3" />
                      Plateau ({plateauInfo.consecutiveHolds} holds)
                    </Badge>
                  )}
                </div>
                {aiCoachEnabled && onAskAi && (
                  <button
                    type="button"
                    onClick={() => onAskAi(exercise)}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--info)] hover:border-[var(--info)] cursor-pointer disabled:opacity-50"
                  >
                    {aiLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                    {aiLoading ? 'Thinking…' : 'Ask AI'}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-snug">{preview.explanation}</p>
              {plateauInfo?.isPlateau && plateauInfo.suggestion && (
                <p className="text-[11px] text-[var(--warning)] leading-snug">
                  {plateauInfo.suggestion}{' '}
                  <button
                    type="button"
                    onClick={() => onOpenSettings(exercise.exercise_id, exercise.exercise_name_snapshot, 'override')}
                    className="underline font-semibold cursor-pointer"
                  >
                    Override target
                  </button>
                </p>
              )}
            </div>
          )}

          {aiCoachEnabled && (aiError || aiSuggestion) && (
            <div className="pt-2 border-t border-[var(--border)]">
              {aiError ? (
                <div className="rounded-lg bg-[rgba(239,68,68,0.1)] border border-[rgba(239,68,68,0.28)] px-2.5 py-2 text-[11px] text-[#f87171] flex items-center justify-between gap-2">
                  <span>{aiError}</span>
                  {onDismissAiSuggestion && (
                    <button
                      type="button"
                      onClick={() => onDismissAiSuggestion(exercise.id)}
                      className="underline shrink-0 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  )}
                </div>
              ) : aiSuggestion ? (
                <div className="rounded-lg bg-[var(--surface)] border border-[rgba(56,189,248,0.35)] p-2.5 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-[var(--info)] inline-flex items-center gap-1">
                      <Sparkles className="h-3 w-3" /> {aiSuggestion.headline}
                    </span>
                    <Badge variant="info" className="text-[9px] px-1.5 py-0">
                      AI • {goalPreset.shortLabel}
                    </Badge>
                  </div>
                  <div className="font-semibold text-[var(--text)] tabular-nums">
                    Aim: {formatWeight(aiSuggestion.recommended_weight_kg, unit)} × {aiSuggestion.recommended_reps} reps × {aiSuggestion.recommended_sets} sets • Rest {aiSuggestion.recommended_rest_seconds}s
                  </div>
                  <p className="text-[var(--text-muted)] leading-snug">{aiSuggestion.reason}</p>
                  {aiSuggestion.caution && (
                    <p className="text-[var(--warning)] leading-snug">
                      {aiSuggestion.clamped ? 'Guardrail: ' : 'Note: '}
                      {aiSuggestion.caution}
                    </p>
                  )}
                  {aiSuggestion.suggested_swap && (
                    <p className="text-[var(--text-muted)]">
                      Alternative idea: <strong className="text-[var(--text)]">{aiSuggestion.suggested_swap}</strong>
                    </p>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    {onApplyAiSuggestion && (
                      <button
                        type="button"
                        onClick={() => onApplyAiSuggestion(exercise.id, aiSuggestion)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] font-bold text-[10px] cursor-pointer"
                      >
                        Apply to Uncompleted Sets
                      </button>
                    )}
                    {onDismissAiSuggestion && (
                      <button
                        type="button"
                        onClick={() => onDismissAiSuggestion(exercise.id)}
                        className="px-2 py-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] font-semibold text-[10px] cursor-pointer"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Optional Notes */}
        {notesOpen && (
          <div className="mt-3">
            <input
              type="text"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => onUpdateNotes(exercise.id, noteDraft)}
              placeholder="Form cue, seat height, grip width, or session notes..."
              className="w-full h-9 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] px-3 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Sets Logging Table */}
      {!isSkipped && (
        <div className="p-3 sm:p-4 space-y-2">
          <div className="grid grid-cols-[2.2rem_1fr_1fr_auto_auto] gap-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
            <span className="text-center">Set</span>
            <span className="text-center">Weight ({unit})</span>
            <span className="text-center">Reps</span>
            <span className="text-center w-11">Done</span>
            <span className="w-8" />
          </div>

          {(() => {
            let workingCounter = 0;
            return exercise.sets.map((set, sIdx) => {
              const isWarmup = Boolean(set.is_warmup);
              if (!isWarmup) workingCounter += 1;
              const displaySetNum = isWarmup ? 'W' : String(workingCounter);
              const prevSet = sIdx > 0 && !exercise.sets[sIdx - 1].is_warmup ? exercise.sets[sIdx - 1] : undefined;
              const prevWorkoutSet = !isWarmup ? previousBySetNumber.get(workingCounter) : undefined;
              const hasCompletedPrevWorkoutSet = Boolean(
                prevWorkoutSet && !prevWorkoutSet.is_skipped && prevWorkoutSet.is_completed !== false
              );
              const prevDiffers =
                hasCompletedPrevWorkoutSet && prevWorkoutSet
                  ? Math.abs(roundWeight(set.weight_kg - prevWorkoutSet.weight_kg)) >= 0.05 ||
                    set.reps !== prevWorkoutSet.reps
                  : false;
              const setDelta =
                !isWarmup && set.is_completed && hasCompletedPrevWorkoutSet && prevWorkoutSet
                  ? compareSetWithPrevious(set, prevWorkoutSet, unit)
                  : null;
              const displayW = kgToDisplay(set.weight_kg, unit);
              const rowDone = set.is_completed;
              const rowSkipped = set.is_skipped;

              return (
                <div
                  key={set.id}
                  className={cn(
                    'rounded-xl border transition-all overflow-hidden',
                    isWarmup
                      ? rowDone
                        ? 'bg-[rgba(245,158,11,0.12)] border-[rgba(245,158,11,0.35)]'
                        : 'bg-[var(--surface-2)]/65 border-dashed border-[var(--border-strong)]'
                      : rowDone
                      ? 'bg-[var(--accent-soft)] border-[rgba(200,241,53,0.3)]'
                      : rowSkipped
                      ? 'bg-[var(--surface-2)]/40 border-dashed border-[var(--border)] opacity-60'
                      : 'bg-[var(--surface-2)] border-[var(--border)]'
                  )}
                >
                  <div className="grid grid-cols-[2.2rem_1fr_1fr_auto_auto] gap-2 items-center p-1.5">
                    <div
                      className={cn(
                        'text-center font-display text-sm font-bold tabular-nums',
                        isWarmup ? 'text-[var(--warning)]' : 'text-[var(--text-muted)]'
                      )}
                      title={isWarmup ? 'Warm-up set (excluded from progression & PRs)' : undefined}
                    >
                      {displaySetNum}
                    </div>

                  {/* Weight input */}
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min={0}
                    value={displayW}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateSet(set.id, {
                        weight_kg: Number.isFinite(val) && val >= 0 ? displayToKg(val, unit) : 0,
                      });
                    }}
                    aria-label={`Set ${set.set_number} weight in ${unit}`}
                    className="h-11 w-full rounded-xl bg-[var(--surface)] border border-[var(--border)] text-center text-base font-bold tabular-nums text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  />

                  {/* Reps input */}
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={500}
                    value={set.reps}
                    onChange={(e) => {
                      const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                      onUpdateSet(set.id, { reps: val });
                    }}
                    aria-label={`Set ${set.set_number} reps`}
                    className="h-11 w-full rounded-xl bg-[var(--surface)] border border-[var(--border)] text-center text-base font-bold tabular-nums text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  />

                  {/* One-tap Completion */}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSet(set.id, {
                        is_completed: !rowDone,
                        is_skipped: false,
                      })
                    }
                    aria-label={rowDone ? `Mark set ${set.set_number} incomplete` : `Complete set ${set.set_number}`}
                    className={cn(
                      'h-11 w-11 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95',
                      rowDone
                        ? 'bg-[var(--accent)] text-[var(--accent-text)] shadow-[0_0_14px_rgba(200,241,53,0.3)]'
                        : 'bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--text-dim)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
                    )}
                  >
                    <Check className="h-5 w-5 stroke-[2.75]" />
                  </button>

                  {/* Quick actions: Copy prev / Skip / Delete */}
                  <div className="flex flex-col gap-0.5 w-8 items-center">
                    {prevSet && !rowDone && (
                      <button
                        type="button"
                        onClick={() => onCopyPreviousSet(set, prevSet)}
                        title="Copy previous set values"
                        aria-label={`Copy set ${prevSet.set_number} into set ${set.set_number}`}
                        className="h-5 w-7 rounded flex items-center justify-center text-[var(--text-dim)] hover:text-[var(--accent)] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSet(set.id, {
                          is_skipped: !rowSkipped,
                          is_completed: false,
                        })
                      }
                      title={rowSkipped ? 'Unskip set' : 'Skip set'}
                      aria-label={rowSkipped ? `Unskip set ${set.set_number}` : `Skip set ${set.set_number}`}
                      className={cn(
                        'h-5 w-7 rounded flex items-center justify-center cursor-pointer',
                        rowSkipped ? 'text-[var(--warning)]' : 'text-[var(--text-dim)] hover:text-[var(--warning)]'
                      )}
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                    </button>
                    {exercise.sets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onRemoveSet(set.id)}
                        title="Remove set"
                        aria-label={`Remove set ${set.set_number}`}
                        className="h-5 w-7 rounded flex items-center justify-center text-[var(--text-dim)] hover:text-[#f87171] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Per-set previous workout reference & optional effort tag */}
                {isWarmup ? (
                  <div className="px-2.5 py-0.5 border-t border-[var(--border)]/60 text-[10px] text-[var(--warning)]/90 flex items-center gap-1">
                    <Flame className="h-3 w-3" /> Warm-up — excluded from progression &amp; PRs
                  </div>
                ) : (previousSets.length > 0 || (rowDone && (offlineSuggestionsEnabled || aiCoachEnabled))) && (
                  <div className="px-2.5 py-1 border-t border-[var(--border)]/70 flex items-center justify-between gap-2 text-[11px] leading-tight">
                    <span className="text-[var(--text-muted)] tabular-nums truncate">
                      {previousSets.length > 0 ? (
                        prevWorkoutSet ? (
                          hasCompletedPrevWorkoutSet ? (
                            <>
                              <span className="text-[var(--text-dim)] font-semibold uppercase tracking-wide text-[10px] mr-1">
                                Prev
                              </span>
                              {formatWeight(prevWorkoutSet.weight_kg, unit)} × {prevWorkoutSet.reps}
                            </>
                          ) : prevWorkoutSet.is_skipped ? (
                            <span className="text-[var(--text-dim)]">Prev: Skipped</span>
                          ) : (
                            <span className="text-[var(--text-dim)]">Prev: Not logged</span>
                          )
                        ) : (
                          <span className="text-[var(--text-dim)]">
                            {previousSummary && previousSummary.completedSets > 0
                              ? `New set • Last had ${previousSummary.completedSets} set${previousSummary.completedSets === 1 ? '' : 's'}`
                              : 'No completed set last time'}
                          </span>
                        )
                      ) : (
                        <span className="text-[var(--text-dim)]">Effort</span>
                      )}
                    </span>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {rowDone && (offlineSuggestionsEnabled || aiCoachEnabled) && (
                        <button
                          type="button"
                          onClick={() => onUpdateSet(set.id, { effort: nextSetEffort(set.effort) })}
                          title="Tap to cycle effort (Easy / Good / Hard / Max)"
                          aria-label={`Set ${set.set_number} effort`}
                          className={cn(
                            'text-[10px] font-semibold px-1.5 py-0.5 rounded-md border cursor-pointer',
                            set.effort === 'easy'
                              ? 'bg-[rgba(34,197,94,0.14)] text-[#4ade80] border-[rgba(34,197,94,0.3)]'
                              : set.effort === 'good'
                              ? 'bg-[rgba(56,189,248,0.14)] text-[var(--info)] border-[rgba(56,189,248,0.3)]'
                              : set.effort === 'hard'
                              ? 'bg-[rgba(245,158,11,0.14)] text-[var(--warning)] border-[rgba(245,158,11,0.3)]'
                              : set.effort === 'max'
                              ? 'bg-[rgba(239,68,68,0.14)] text-[#f87171] border-[rgba(239,68,68,0.3)]'
                              : 'bg-[var(--surface)] text-[var(--text-dim)] border-[var(--border)] hover:text-[var(--text)]'
                          )}
                        >
                          {set.effort
                            ? SET_EFFORT_OPTIONS.find((o) => o.id === set.effort)?.shortLabel
                            : 'Effort'}
                        </button>
                      )}

                      {setDelta ? (
                        <span
                          className={cn(
                            'font-semibold tabular-nums shrink-0 text-[10px] px-1.5 py-0.5 rounded-md',
                            setDelta.kind === 'up'
                              ? 'bg-[rgba(200,241,53,0.16)] text-[var(--accent)]'
                              : setDelta.kind === 'down'
                              ? 'bg-[rgba(245,158,11,0.16)] text-[var(--warning)]'
                              : 'bg-[var(--surface)] text-[var(--text-muted)]'
                          )}
                        >
                          {setDelta.label}
                        </span>
                      ) : (
                        hasCompletedPrevWorkoutSet &&
                        prevWorkoutSet &&
                        !rowDone &&
                        !rowSkipped &&
                        prevDiffers && (
                          <button
                            type="button"
                            onClick={() => onCopyPreviousSet(set, prevWorkoutSet)}
                            aria-label={`Use previous workout values for set ${set.set_number}`}
                            className="text-[10px] font-semibold text-[var(--accent)] hover:underline shrink-0 cursor-pointer"
                          >
                            Use
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          });
          })()}

          <div className="pt-1 flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onAddSet(exercise.id)}
              className="flex-1 min-w-[120px] h-10 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-dashed border-[var(--border-strong)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent)] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add Set
            </button>
            {onGenerateWarmups && (
              exercise.sets.some((s) => s.is_warmup) ? (
                onClearWarmups && (
                  <button
                    type="button"
                    onClick={() => onClearWarmups(exercise.id)}
                    className="h-10 px-3 rounded-xl bg-[var(--surface-2)] hover:bg-[rgba(239,68,68,0.1)] border border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] hover:text-[#f87171] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" /> Clear Warm-Ups
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const firstWorkingW =
                      exercise.sets.find((s) => !s.is_warmup && s.weight_kg > 0)?.weight_kg ??
                      effectiveProg.current_target_weight_kg ??
                      0;
                    onGenerateWarmups(exercise.id, firstWorkingW);
                  }}
                  className="h-10 px-3 rounded-xl bg-[var(--surface-2)] hover:bg-[rgba(245,158,11,0.12)] border border-[var(--border)] text-xs font-semibold text-[var(--warning)] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Flame className="h-3.5 w-3.5" /> Warm-Up
                </button>
              )
            )}
          </div>
        </div>
      )}
    </Card>
  );
};
