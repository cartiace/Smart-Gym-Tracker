import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Plus,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { Badge, Button, Input, Label, Modal, Textarea } from '../ui/primitives';
import { ExercisePickerModal } from './ExercisePickerModal';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';
import {
  updateCompletedWorkoutSession,
  type EditedExerciseInput,
  type EditedSetInput,
} from '../../db/repository';
import type {
  EquipmentType,
  Exercise,
  HydratedWorkoutSession,
  MuscleGroup,
  WeightUnit,
} from '../../types/domain';
import { cn, displayToKg, formatDateTime, kgToDisplay } from '../../lib/utils';

interface DraftExercise extends EditedExerciseInput {
  draftKey: string;
  exercise_name: string;
  muscle_group: MuscleGroup;
  equipment_type: EquipmentType;
}

interface EditWorkoutModalProps {
  session: HydratedWorkoutSession | null;
  unit: WeightUnit;
  onClose: () => void;
  onSaved: (updated: HydratedWorkoutSession) => void;
}

type PickerState =
  | { mode: 'add' }
  | { mode: 'swap'; draftKey: string }
  | { mode: 'replaced'; draftKey: string }
  | null;

export const EditWorkoutModal: React.FC<EditWorkoutModalProps> = ({
  session,
  unit,
  onClose,
  onSaved,
}) => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const refresh = useAppStore((s) => s.refresh);
  const toast = useAppStore((s) => s.toast);

  const [notes, setNotes] = useState('');
  const [exercises, setExercises] = useState<DraftExercise[]>([]);
  const [picker, setPicker] = useState<PickerState>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!session) return;
    setNotes(session.notes || '');
    setExercises(
      session.exercises.map((ce, idx) => ({
        draftKey: ce.id || `ex-${idx}-${Date.now()}`,
        id: ce.id,
        exercise_id: ce.exercise_id,
        exercise_name: ce.exercise_name_snapshot,
        muscle_group: ce.primary_muscle_group_snapshot,
        equipment_type: ce.equipment_type_snapshot,
        replaced_exercise_id_snapshot: ce.replaced_exercise_id_snapshot ?? null,
        replaced_exercise_name_snapshot: ce.replaced_exercise_name_snapshot ?? null,
        prescribed_sets_count: ce.prescribed_sets_count,
        status: ce.status,
        notes: ce.notes || '',
        sets: ce.sets
          .slice()
          .sort((a, b) => a.set_number - b.set_number)
          .map((st) => ({
            id: st.id,
            set_number: st.set_number,
            weight_kg: st.weight_kg,
            reps: st.reps,
            is_completed: st.is_completed,
            is_skipped: st.is_skipped,
            is_warmup: st.is_warmup,
            effort: st.effort ?? null,
          })),
      }))
    );
  }, [session?.id]);

  if (!session) return null;

  const updateExercise = (draftKey: string, updater: (ex: DraftExercise) => DraftExercise) => {
    setExercises((prev) => prev.map((ex) => (ex.draftKey === draftKey ? updater(ex) : ex)));
  };

  const updateSet = (
    draftKey: string,
    setIdx: number,
    patch: Partial<EditedSetInput>
  ) => {
    updateExercise(draftKey, (ex) => ({
      ...ex,
      sets: ex.sets.map((s, i) => {
        if (i !== setIdx) return s;
        const nextSkipped = patch.is_completed ? false : (patch.is_skipped ?? s.is_skipped);
        const nextCompleted = patch.is_skipped ? false : (patch.is_completed ?? s.is_completed);
        return { ...s, ...patch, is_completed: nextCompleted, is_skipped: nextSkipped };
      }),
    }));
  };

  const addSet = (draftKey: string) => {
    updateExercise(draftKey, (ex) => {
      const last = ex.sets[ex.sets.length - 1];
      return {
        ...ex,
        sets: [
          ...ex.sets,
          {
            set_number: ex.sets.length + 1,
            weight_kg: last?.weight_kg ?? 0,
            reps: last?.reps ?? 8,
            is_completed: true,
            is_skipped: false,
            is_warmup: false,
            effort: null,
          },
        ],
      };
    });
  };

  const removeSet = (draftKey: string, setIdx: number) => {
    updateExercise(draftKey, (ex) => {
      const remaining = ex.sets
        .filter((_, i) => i !== setIdx)
        .map((s, i) => ({ ...s, set_number: i + 1 }));
      return {
        ...ex,
        prescribed_sets_count: Math.max(1, Math.min(ex.prescribed_sets_count, remaining.length || 1)),
        sets: remaining,
      };
    });
  };

  const handlePickerSelect = (payload: {
    exercise: Exercise;
    targetSets: number;
    startingWeightKg: number | null;
  }) => {
    if (!picker) return;
    const chosen = payload.exercise;

    if (picker.mode === 'add') {
      const count = Math.max(1, payload.targetSets || 3);
      const startW = payload.startingWeightKg ?? 0;
      setExercises((prev) => [
        ...prev,
        {
          draftKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          exercise_id: chosen.id,
          exercise_name: chosen.name,
          muscle_group: chosen.primary_muscle_group,
          equipment_type: chosen.equipment_type,
          replaced_exercise_id_snapshot: null,
          replaced_exercise_name_snapshot: null,
          prescribed_sets_count: count,
          status: 'completed',
          notes: '',
          sets: Array.from({ length: count }, (_, i) => ({
            set_number: i + 1,
            weight_kg: startW,
            reps: 8,
            is_completed: true,
            is_skipped: false,
            is_warmup: false,
            effort: null,
          })),
        },
      ]);
    } else if (picker.mode === 'swap') {
      updateExercise(picker.draftKey, (ex) => {
        if (chosen.id === ex.exercise_id) return ex;
        const revertedToOriginal = ex.replaced_exercise_id_snapshot === chosen.id;
        return {
          ...ex,
          exercise_id: chosen.id,
          exercise_name: chosen.name,
          muscle_group: chosen.primary_muscle_group,
          equipment_type: chosen.equipment_type,
          replaced_exercise_id_snapshot: revertedToOriginal
            ? null
            : ex.replaced_exercise_id_snapshot ?? ex.exercise_id,
          replaced_exercise_name_snapshot: revertedToOriginal
            ? null
            : ex.replaced_exercise_name_snapshot ?? ex.exercise_name,
          sets: ex.sets.map((s) => ({ ...s, id: undefined })),
        };
      });
    } else if (picker.mode === 'replaced') {
      updateExercise(picker.draftKey, (ex) => ({
        ...ex,
        replaced_exercise_id_snapshot: chosen.id === ex.exercise_id ? null : chosen.id,
        replaced_exercise_name_snapshot: chosen.id === ex.exercise_id ? null : chosen.name,
      }));
    }

    setPicker(null);
  };

  const handleSave = async () => {
    if (!currentUser || saving) return;
    setSaving(true);
    try {
      const updated = await updateCompletedWorkoutSession(currentUser.id, session.id, {
        notes,
        exercises: exercises.map((ex) => ({
          id: ex.id,
          exercise_id: ex.exercise_id,
          replaced_exercise_id_snapshot: ex.replaced_exercise_id_snapshot,
          replaced_exercise_name_snapshot: ex.replaced_exercise_name_snapshot,
          prescribed_sets_count: ex.prescribed_sets_count,
          status: ex.status,
          notes: ex.notes,
          sets: ex.sets,
        })),
      });
      await refresh();
      toast({
        title: 'Workout updated',
        description: 'Volume, PRs, and progression targets were recalculated.',
        variant: 'success',
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      toast({
        title: 'Could not save edits',
        description: err instanceof Error ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const activePickerEx =
    picker && picker.mode !== 'add'
      ? exercises.find((e) => e.draftKey === picker.draftKey) ?? null
      : null;

  return (
    <>
      <Modal
        open={Boolean(session)}
        onClose={onClose}
        title={`Edit ${session.workout_day_name_snapshot}`}
        description={`${session.gym_name_snapshot ? `${session.gym_name_snapshot} • ` : ''}${formatDateTime(session.completed_at ?? session.started_at)}`}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-[rgba(200,241,53,0.08)] border border-[rgba(200,241,53,0.22)] px-3 py-2 text-[11px] text-[var(--text-muted)]">
            Saving recalculates total volume, sets/reps, personal records, and progression targets for every affected exercise (and updates live “Prev” targets).
          </div>

          <div className="space-y-3">
            {exercises.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">
                No exercises left in this workout. Add one below or cancel.
              </div>
            ) : (
              exercises.map((ex) => (
                <div
                  key={ex.draftKey}
                  className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3 space-y-2.5"
                >
                  {/* Exercise Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-[var(--text)]">
                        {ex.exercise_name}
                      </div>
                      <div className="text-[11px] text-[var(--text-dim)]">
                        {ex.muscle_group} • {ex.equipment_type}
                      </div>
                      {ex.replaced_exercise_name_snapshot ? (
                        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                          <Badge variant="accent">
                            <ArrowLeftRight className="h-3 w-3" />
                            Substituted from {ex.replaced_exercise_name_snapshot}
                          </Badge>
                          <button
                            type="button"
                            onClick={() => setPicker({ mode: 'replaced', draftKey: ex.draftKey })}
                            className="text-[10px] font-semibold text-[var(--info)] hover:underline cursor-pointer"
                          >
                            Change
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(ex.draftKey, (cur) => ({
                                ...cur,
                                replaced_exercise_id_snapshot: null,
                                replaced_exercise_name_snapshot: null,
                              }))
                            }
                            aria-label="Clear substituted exercise tag"
                            className="text-[10px] font-semibold text-[var(--text-dim)] hover:text-[var(--text)] inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <X className="h-3 w-3" /> Clear
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPicker({ mode: 'replaced', draftKey: ex.draftKey })}
                          className="mt-1 text-[10px] font-semibold text-[var(--text-muted)] hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowLeftRight className="h-3 w-3" /> Mark substituted from…
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-8 px-2.5 text-[11px]"
                        onClick={() => setPicker({ mode: 'swap', draftKey: ex.draftKey })}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" /> Swap
                      </Button>
                      <button
                        type="button"
                        onClick={() =>
                          setExercises((prev) => prev.filter((item) => item.draftKey !== ex.draftKey))
                        }
                        aria-label={`Remove ${ex.exercise_name}`}
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[#f87171] hover:bg-[rgba(239,68,68,0.1)] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Sets Header */}
                  <div className="grid grid-cols-[1.8rem_1fr_1fr_auto_auto_auto] gap-1.5 px-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
                    <span className="text-center">Set</span>
                    <span className="text-center">Wt ({unit})</span>
                    <span className="text-center">Reps</span>
                    <span className="text-center w-9">Done</span>
                    <span className="w-7" />
                    <span className="w-7" />
                  </div>

                  {/* Set Rows */}
                  <div className="space-y-1.5">
                    {ex.sets.map((s, sIdx) => (
                      <div
                        key={s.id ?? `new-set-${ex.draftKey}-${sIdx}`}
                        className={cn(
                          'grid grid-cols-[1.8rem_1fr_1fr_auto_auto_auto] gap-1.5 items-center p-1 rounded-lg border',
                          s.is_completed
                            ? 'bg-[var(--accent-soft)] border-[rgba(200,241,53,0.28)]'
                            : s.is_skipped
                            ? 'bg-[var(--surface)]/50 border-dashed border-[var(--border)] opacity-60'
                            : 'bg-[var(--surface)] border-[var(--border)]'
                        )}
                      >
                        <span className="text-center text-xs font-bold tabular-nums text-[var(--text-muted)]">
                          {sIdx + 1}
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          min={0}
                          value={kgToDisplay(s.weight_kg, unit)}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            updateSet(ex.draftKey, sIdx, {
                              weight_kg: Number.isFinite(val) && val >= 0 ? displayToKg(val, unit) : 0,
                            });
                          }}
                          aria-label={`${ex.exercise_name} set ${sIdx + 1} weight`}
                          className="h-9 w-full rounded-lg bg-[var(--surface)] border border-[var(--border)] text-center text-sm font-bold tabular-nums text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={500}
                          value={s.reps}
                          onChange={(e) => {
                            const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                            updateSet(ex.draftKey, sIdx, { reps: val });
                          }}
                          aria-label={`${ex.exercise_name} set ${sIdx + 1} reps`}
                          className="h-9 w-full rounded-lg bg-[var(--surface)] border border-[var(--border)] text-center text-sm font-bold tabular-nums text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateSet(ex.draftKey, sIdx, { is_completed: !s.is_completed })
                          }
                          aria-label={`Toggle set ${sIdx + 1} completed`}
                          className={cn(
                            'h-9 w-9 rounded-lg flex items-center justify-center cursor-pointer',
                            s.is_completed
                              ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                              : 'bg-[var(--surface-2)] border border-[var(--border-strong)] text-[var(--text-dim)]'
                          )}
                        >
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSet(ex.draftKey, sIdx, { is_skipped: !s.is_skipped })
                          }
                          title={s.is_skipped ? 'Unskip set' : 'Skip set'}
                          aria-label={`Toggle set ${sIdx + 1} skipped`}
                          className={cn(
                            'h-9 w-7 rounded-lg flex items-center justify-center cursor-pointer',
                            s.is_skipped
                              ? 'text-[var(--warning)]'
                              : 'text-[var(--text-dim)] hover:text-[var(--warning)]'
                          )}
                        >
                          <SkipForward className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSet(ex.draftKey, sIdx)}
                          disabled={ex.sets.length <= 1}
                          title="Remove set"
                          aria-label={`Remove set ${sIdx + 1}`}
                          className="h-9 w-7 rounded-lg flex items-center justify-center text-[var(--text-dim)] hover:text-[#f87171] disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => addSet(ex.draftKey)}
                      className="h-8 px-3 rounded-lg bg-[var(--surface)] border border-dashed border-[var(--border-strong)] text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--accent)] flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Set
                    </button>
                    <Input
                      value={ex.notes}
                      onChange={(e) =>
                        updateExercise(ex.draftKey, (cur) => ({ ...cur, notes: e.target.value }))
                      }
                      placeholder="Exercise note (optional)"
                      className="h-8 text-xs flex-1"
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          <Button
            variant="outline"
            size="sm"
            className="w-full h-10 border-dashed"
            onClick={() => setPicker({ mode: 'add' })}
          >
            <Plus className="h-4 w-4" /> Add Exercise to This Workout
          </Button>

          <div>
            <Label>Session Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional workout notes..."
            />
          </div>

          <div className="pt-2 border-t border-[var(--border)] flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </Button>
          </div>
        </div>
      </Modal>

      <ExercisePickerModal
        open={Boolean(picker)}
        onClose={() => setPicker(null)}
        title={
          picker?.mode === 'swap'
            ? `Replace ${activePickerEx?.exercise_name ?? 'Exercise'}`
            : picker?.mode === 'replaced'
            ? 'Which exercise was substituted?'
            : 'Add Exercise to Workout'
        }
        description={
          picker?.mode === 'swap'
            ? 'Records the original exercise as substituted from automatically.'
            : picker?.mode === 'replaced'
            ? 'Marks the original planned movement replaced by this exercise in history.'
            : 'Add a missed exercise to this completed workout.'
        }
        showSetConfig={picker?.mode === 'add'}
        initialMuscleFilter={activePickerEx?.muscle_group ?? 'All'}
        excludeExerciseId={picker?.mode === 'add' ? null : activePickerEx?.exercise_id ?? null}
        onSelect={handlePickerSelect}
      />
    </>
  );
};
