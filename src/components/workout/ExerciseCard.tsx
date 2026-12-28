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
} from 'lucide-react';
import type { CompletedExercise, CompletedSet, ProgressionSettings, WeightUnit } from '../../types/domain';
import { Card, Badge } from '../ui/primitives';
import { buildLiveProgressionPreview, DEFAULT_PROGRESSION_CONFIG } from '../../lib/progression-engine';
import { isExerciseSharedAcrossGyms } from '../../lib/gym-scope';
import { cn, displayToKg, formatSetsInline, kgToDisplay } from '../../lib/utils';

interface ExerciseCardProps {
  exercise: CompletedExercise & { sets: CompletedSet[] };
  index: number;
  totalExercises: number;
  progression: ProgressionSettings | undefined;
  gymName?: string;
  showGymScopeBadge?: boolean;
  unit: WeightUnit;
  onUpdateSet: (setId: string, patch: Partial<Pick<CompletedSet, 'weight_kg' | 'reps' | 'is_completed' | 'is_skipped'>>) => void;
  onAddSet: (completedExerciseId: string) => void;
  onRemoveSet: (setId: string) => void;
  onCopyPreviousSet: (set: CompletedSet, prevSet: CompletedSet) => void;
  onUpdateNotes: (completedExerciseId: string, notes: string) => void;
  onToggleSkipExercise: (completedExerciseId: string, currentlySkipped: boolean) => void;
  onSwapExercise: (exercise: CompletedExercise & { sets: CompletedSet[] }) => void;
  onRevertSwap: (completedExerciseId: string) => void;
  onMakeSwapPermanent: (completedExerciseId: string) => void;
  onRemoveExercise: (completedExerciseId: string) => void;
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
  gymName,
  showGymScopeBadge = false,
  unit,
  onUpdateSet,
  onAddSet,
  onRemoveSet,
  onCopyPreviousSet,
  onUpdateNotes,
  onToggleSkipExercise,
  onSwapExercise,
  onRevertSwap,
  onMakeSwapPermanent,
  onRemoveExercise,
  onMoveUp,
  onMoveDown,
  onOpenSettings,
  onOpenHistory,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(Boolean(exercise.notes));
  const [noteDraft, setNoteDraft] = useState(exercise.notes);

  const isSkipped = exercise.status === 'skipped';

  const rawTargetW =
    progression?.current_target_weight_kg ?? exercise.target_weight_kg_snapshot ?? null;
  const isUnestablishedFirstTime =
    !progression?.manual_override &&
    !exercise.previous_summary_snapshot &&
    (progression?.starting_weight_kg === null || progression?.starting_weight_kg === undefined) &&
    (rawTargetW === null || rawTargetW === 0);

  const effectiveProg = {
    enabled: progression?.enabled ?? DEFAULT_PROGRESSION_CONFIG.enabled,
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
    })),
    unit
  );

  const previousSets = exercise.previous_summary_snapshot?.sets ?? [];
  const previousText = previousSets.length > 0 ? formatSetsInline(previousSets, unit) : 'First time logged';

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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="flex items-center justify-between sm:block gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)] block">
                Previous Performance
              </span>
              <span className="font-semibold text-[var(--text)] tabular-nums">{previousText}</span>
            </div>
            <div className="flex items-center justify-between sm:block gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)] block">
                Current Target
              </span>
              <span className="font-semibold text-[var(--accent)] tabular-nums">
                {preview.currentTargetLabel}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border)] flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={badgeVariant}>
                {statusIcon}
                {preview.headline}
              </Badge>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">{preview.explanation}</p>
          </div>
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

          {exercise.sets.map((set, sIdx) => {
            const prevSet = sIdx > 0 ? exercise.sets[sIdx - 1] : undefined;
            const displayW = kgToDisplay(set.weight_kg, unit);
            const rowDone = set.is_completed;
            const rowSkipped = set.is_skipped;

            return (
              <div
                key={set.id}
                className={cn(
                  'grid grid-cols-[2.2rem_1fr_1fr_auto_auto] gap-2 items-center p-1.5 rounded-xl border transition-all',
                  rowDone
                    ? 'bg-[var(--accent-soft)] border-[rgba(200,241,53,0.3)]'
                    : rowSkipped
                    ? 'bg-[var(--surface-2)]/40 border-dashed border-[var(--border)] opacity-60'
                    : 'bg-[var(--surface-2)] border-[var(--border)]'
                )}
              >
                <div className="text-center font-display text-sm font-bold tabular-nums text-[var(--text-muted)]">
                  {set.set_number}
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
            );
          })}

          <div className="pt-1 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAddSet(exercise.id)}
              className="flex-1 h-10 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-dashed border-[var(--border-strong)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent)] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add Set
            </button>
          </div>
        </div>
      )}
    </Card>
  );
};
