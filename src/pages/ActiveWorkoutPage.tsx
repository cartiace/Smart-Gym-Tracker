import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Pause,
  Play,
  CheckCircle2,
  Plus,
  XCircle,
  Dumbbell,
  Timer,
} from 'lucide-react';
import { Button, ConfirmDialog, EmptyState, Textarea } from '../components/ui/primitives';
import { ExerciseCard } from '../components/workout/ExerciseCard';
import { ExercisePickerModal } from '../components/workout/ExercisePickerModal';
import { ExerciseSettingsModal } from '../components/workout/ExerciseSettingsModal';
import { WorkoutSummaryModal } from '../components/workout/WorkoutSummaryModal';
import { RestTimerBar } from '../components/layout/RestTimerBar';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useRestTimerStore } from '../store/useRestTimerStore';
import {
  addExerciseToActiveSession,
  addSetToActiveExercise,
  cancelActiveSession,
  completeWorkoutSession,
  removeExerciseFromActiveSession,
  removeSetFromActiveExercise,
  reorderActiveSessionExercises,
  togglePauseActiveSession,
  updateActiveExerciseMeta,
  updateActiveSessionNotes,
  updateActiveSet,
} from '../db/repository';
import { formatDuration } from '../lib/utils';

export const ActiveWorkoutPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const {
    activeSession,
    preferences,
    progressionSettings,
    activeWorkoutCompletion,
    setCompletionResult,
    navigate,
    refresh,
    toast,
  } = useAppStore();
  const restTimer = useRestTimerStore();
  const unit = preferences?.weight_unit ?? 'kg';

  const [, setTick] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState(activeSession?.notes ?? '');
  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    exerciseId: string | null;
    name: string;
    tab: 'settings' | 'override';
  }>({ open: false, exerciseId: null, name: '', tab: 'settings' });
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    setNotesDraft(activeSession?.notes ?? '');
  }, [activeSession?.id]);

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') return;
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeSession?.status, activeSession?.id]);

  if (!activeSession && !activeWorkoutCompletion) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <EmptyState
          icon={<Dumbbell className="h-6 w-6" />}
          title="No active workout"
          description="Start a workout from your Dashboard or Splits page."
          action={<Button onClick={() => navigate('home')}>Go to Dashboard</Button>}
        />
      </div>
    );
  }

  const elapsedSec = activeSession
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

  const totalWorkingSets = activeSession
    ? activeSession.exercises
        .filter((e) => e.status !== 'skipped')
        .reduce((acc, e) => acc + e.sets.filter((s) => !s.is_warmup).length, 0)
    : 0;

  const completedWorkingSets = activeSession
    ? activeSession.exercises
        .filter((e) => e.status !== 'skipped')
        .reduce((acc, e) => acc + e.sets.filter((s) => !s.is_warmup && s.is_completed).length, 0)
    : 0;

  const progressPct = totalWorkingSets > 0 ? Math.round((completedWorkingSets / totalWorkingSets) * 100) : 0;

  const handleFinish = async () => {
    if (!currentUser || !activeSession || finishing) return;
    setFinishing(true);
    try {
      const result = await completeWorkoutSession(currentUser.id, activeSession.id);
      restTimer.skip();
      setCompletionResult(result);
      await refresh();
    } catch (err) {
      toast({
        title: 'Could not finish workout',
        description: err instanceof Error ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setFinishing(false);
    }
  };

  const handleCancel = async () => {
    if (!currentUser || !activeSession) return;
    await cancelActiveSession(currentUser.id, activeSession.id);
    restTimer.skip();
    await refresh();
    toast({ title: 'Workout cancelled', description: 'Cycle position and history were left unchanged.' });
    navigate('home');
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    if (!currentUser || !activeSession) return;
    const ids = activeSession.exercises.map((e) => e.id);
    const swapIdx = index + direction;
    if (swapIdx < 0 || swapIdx >= ids.length) return;
    [ids[index], ids[swapIdx]] = [ids[swapIdx], ids[index]];
    await reorderActiveSessionExercises(currentUser.id, activeSession.id, ids);
    await refresh();
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] pb-36">
      {/* Sticky Minimal Top Header */}
      {activeSession && (
        <header className="sticky top-0 z-30 pt-safe bg-[var(--surface)]/95 backdrop-blur-lg border-b border-[var(--border)]">
          <div className="max-w-3xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => navigate('home')}
                aria-label="Minimize workout"
                className="h-10 w-10 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer shrink-0"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-base sm:text-lg font-bold text-[var(--text)] truncate">
                  {activeSession.workout_day_name_snapshot}
                </h1>
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
                  <span className={activeSession.status === 'paused' ? 'text-[var(--warning)] font-semibold' : ''}>
                    {formatDuration(elapsedSec)} {activeSession.status === 'paused' ? '(Paused)' : ''}
                  </span>
                  <span>•</span>
                  <span>
                    {completedWorkingSets}/{totalWorkingSets} sets
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  if (!currentUser) return;
                  await togglePauseActiveSession(currentUser.id, activeSession.id);
                  await refresh();
                }}
                aria-label={activeSession.status === 'paused' ? 'Resume workout' : 'Pause workout'}
                className="h-10 w-10 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] flex items-center justify-center hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                {activeSession.status === 'paused' ? <Play className="h-4 w-4 fill-current" /> : <Pause className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => restTimer.setExpanded(!restTimer.expanded)}
                aria-label="Toggle rest timer"
                className="h-10 w-10 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--accent)] flex items-center justify-center hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <Timer className="h-4 w-4" />
              </button>
              <Button size="sm" onClick={() => setFinishConfirmOpen(true)} disabled={finishing} className="h-10 px-3.5">
                <CheckCircle2 className="h-4 w-4" /> Finish
              </Button>
            </div>
          </div>

          {/* Live session completion progress bar */}
          <div className="h-1 w-full bg-[var(--surface-2)]">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </header>
      )}

      {/* Exercise Stack */}
      {activeSession && (
        <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-5 space-y-4">
          {activeSession.exercises.length === 0 ? (
            <EmptyState
              icon={<Dumbbell className="h-6 w-6" />}
              title="Add exercises to start logging"
              description="Every change auto-saves immediately so you never lose progress if the app closes."
              action={
                <Button onClick={() => setPickerOpen(true)}>
                  <Plus className="h-4 w-4" /> Add Exercise
                </Button>
              }
            />
          ) : (
            activeSession.exercises.map((ce, idx) => {
              const prog = progressionSettings.find((p) => p.exercise_id === ce.exercise_id);
              return (
                <ExerciseCard
                  key={ce.id}
                  exercise={ce}
                  index={idx}
                  totalExercises={activeSession.exercises.length}
                  progression={prog}
                  unit={unit}
                  onUpdateSet={async (setId, patch) => {
                    if (!currentUser) return;
                    const updated = await updateActiveSet(currentUser.id, setId, patch);
                    if (updated?.is_completed && patch.is_completed && preferences?.auto_start_rest_timer) {
                      restTimer.start(preferences.default_rest_seconds);
                    }
                    await refresh();
                  }}
                  onAddSet={async (ceId) => {
                    if (!currentUser) return;
                    await addSetToActiveExercise(currentUser.id, ceId, true);
                    await refresh();
                  }}
                  onRemoveSet={async (setId) => {
                    if (!currentUser) return;
                    await removeSetFromActiveExercise(currentUser.id, setId);
                    await refresh();
                  }}
                  onCopyPreviousSet={async (set, prevSet) => {
                    if (!currentUser) return;
                    await updateActiveSet(currentUser.id, set.id, {
                      weight_kg: prevSet.weight_kg,
                      reps: prevSet.reps,
                    });
                    await refresh();
                  }}
                  onUpdateNotes={async (ceId, notes) => {
                    if (!currentUser) return;
                    await updateActiveExerciseMeta(currentUser.id, ceId, { notes });
                    await refresh();
                  }}
                  onToggleSkipExercise={async (ceId, currentlySkipped) => {
                    if (!currentUser) return;
                    await updateActiveExerciseMeta(currentUser.id, ceId, {
                      status: currentlySkipped ? 'pending' : 'skipped',
                    });
                    await refresh();
                  }}
                  onRemoveExercise={async (ceId) => {
                    if (!currentUser) return;
                    await removeExerciseFromActiveSession(currentUser.id, ceId);
                    await refresh();
                  }}
                  onMoveUp={() => handleReorder(idx, -1)}
                  onMoveDown={() => handleReorder(idx, 1)}
                  onOpenSettings={(exerciseId, name, tab = 'settings') =>
                    setSettingsModal({ open: true, exerciseId, name, tab })
                  }
                  onOpenHistory={(exerciseId) => navigate('exercise-detail', { exerciseId })}
                />
              );
            })
          )}

          {/* Add Exercise + Session Notes + Cancel */}
          <div className="space-y-4 pt-2">
            <Button variant="outline" className="w-full h-12 border-dashed" onClick={() => setPickerOpen(true)}>
              <Plus className="h-4.5 w-4.5" /> Add Exercise to Workout
            </Button>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                Session Notes
              </label>
              <Textarea
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                onBlur={async () => {
                  if (!currentUser) return;
                  await updateActiveSessionNotes(currentUser.id, activeSession.id, notesDraft);
                }}
                placeholder="Energy level, sleep quality, gym notes..."
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button variant="danger" size="sm" onClick={() => setCancelConfirmOpen(true)}>
                <XCircle className="h-4 w-4" /> Cancel Workout
              </Button>
              <span className="text-[11px] text-[var(--text-dim)]">Auto-saved to device</span>
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Floating Rest Timer */}
      {activeSession && <RestTimerBar insideActiveWorkout />}

      {/* Modals */}
      <ExercisePickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Add Exercise to Session"
        onSelect={async ({ exercise, targetSets }) => {
          if (!currentUser || !activeSession) return;
          await addExerciseToActiveSession(currentUser.id, activeSession.id, exercise.id, targetSets);
          await refresh();
          toast({ title: 'Exercise added', description: exercise.name, variant: 'success' });
        }}
      />

      <ExerciseSettingsModal
        open={settingsModal.open}
        onClose={() => setSettingsModal((s) => ({ ...s, open: false }))}
        exerciseId={settingsModal.exerciseId}
        exerciseName={settingsModal.name}
        initialTab={settingsModal.tab}
      />

      <ConfirmDialog
        open={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        onConfirm={handleCancel}
        title="Cancel active workout?"
        message="This will discard the unfinished session. Your training cycle position and historical workout records will not be changed."
        confirmLabel="Discard Workout"
        destructive
      />

      <ConfirmDialog
        open={finishConfirmOpen}
        onClose={() => setFinishConfirmOpen(false)}
        onConfirm={handleFinish}
        title="Finish workout?"
        message={`Save this session with ${completedWorkingSets} completed set${completedWorkingSets === 1 ? '' : 's'}? Progressive overload targets, personal records, and your next training block will update automatically.`}
        confirmLabel="Complete & Save"
      />

      <WorkoutSummaryModal
        result={activeWorkoutCompletion}
        unit={unit}
        onClose={() => {
          setCompletionResult(null);
          navigate('home');
        }}
      />
    </div>
  );
};
