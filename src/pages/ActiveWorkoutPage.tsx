import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Pause,
  Play,
  CheckCircle2,
  Plus,
  XCircle,
  Dumbbell,
  Timer,
  MapPin,
} from 'lucide-react';
import { Button, ConfirmDialog, EmptyState, Modal, Textarea, Badge } from '../components/ui/primitives';
import { ExerciseCard, type RecentExerciseSession } from '../components/workout/ExerciseCard';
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
  applyAiSuggestionToActiveExercise,
  applyWarmupSetsToActiveExercise,
  cancelActiveSession,
  clearWarmupSetsFromActiveExercise,
  completeWorkoutSession,
  makeSwappedExercisePermanent,
  removeExerciseFromActiveSession,
  removeSetFromActiveExercise,
  reorderActiveSessionExercises,
  revertSwappedExerciseInActiveSession,
  swapExerciseInActiveSession,
  switchActiveSessionGym,
  togglePauseActiveSession,
  updateActiveExerciseMeta,
  updateActiveSessionNotes,
  updateActiveSet,
} from '../db/repository';
import {
  getAiApiKey,
  requestAiExerciseSuggestion,
  type AiExerciseSuggestion,
} from '../lib/ai-coach';
import { isExerciseSharedAcrossGyms, resolveProgressionGymKey } from '../lib/gym-scope';
import { detectExercisePlateau } from '../lib/progression-engine';
import { resolveEffectiveTrainingGoal } from '../lib/training-goals';
import { generateWarmupSets } from '../lib/warmup-generator';
import { formatDuration } from '../lib/utils';
import type { CompletedExercise, CompletedSet, Exercise } from '../types/domain';

export const ActiveWorkoutPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const {
    activeSession,
    preferences,
    gyms,
    templates,
    progressionSettings,
    progressionHistory,
    sessions,
    completedExercises,
    completedSets,
    activeWorkoutCompletion,
    setCompletionResult,
    navigate,
    refresh,
    toast,
  } = useAppStore();
  const restTimer = useRestTimerStore();
  const unit = preferences?.weight_unit ?? 'kg';
  const offlineSuggestionsEnabled = preferences?.offline_suggestions_enabled !== false;
  const aiCoachEnabled = Boolean(preferences?.ai_coach_enabled);
  const activeTemplate = useMemo(
    () => (activeSession?.template_id ? templates.find((t) => t.id === activeSession.template_id) ?? null : null),
    [activeSession?.template_id, templates]
  );

  const [aiSuggestions, setAiSuggestions] = useState<Record<string, AiExerciseSuggestion>>({});
  const [aiLoadingByEx, setAiLoadingByEx] = useState<Record<string, boolean>>({});
  const [aiErrorByEx, setAiErrorByEx] = useState<Record<string, string>>({});

  const [, setTick] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [gymSwitchOpen, setGymSwitchOpen] = useState(false);
  const [swapTarget, setSwapTarget] = useState<(CompletedExercise & { sets: CompletedSet[] }) | null>(null);
  const [pendingSwap, setPendingSwap] = useState<{ exercise: Exercise; makePermanent: boolean } | null>(null);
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

  const recentSessionsByExerciseId = useMemo(() => {
    const map = new Map<string, RecentExerciseSession[]>();
    if (!activeSession) return map;

    const completedSessionMap = new Map(
      sessions
        .filter((s) => s.status === 'completed' && s.id !== activeSession.id)
        .map((s) => [s.id, s])
    );
    if (completedSessionMap.size === 0) return map;

    const setsByCompletedExId = new Map<string, CompletedSet[]>();
    for (const st of completedSets) {
      if (st.is_warmup) continue;
      const list = setsByCompletedExId.get(st.completed_exercise_id);
      if (list) list.push(st);
      else setsByCompletedExId.set(st.completed_exercise_id, [st]);
    }

    const activeGymId = activeSession.gym_id;
    const exerciseScopeMap = new Map(
      activeSession.exercises.map((ce) => [
        ce.exercise_id,
        isExerciseSharedAcrossGyms(ce.equipment_type_snapshot),
      ])
    );

    for (const ce of completedExercises) {
      if (ce.status === 'skipped') continue;
      const isShared = exerciseScopeMap.get(ce.exercise_id);
      if (isShared === undefined) continue;
      const s = completedSessionMap.get(ce.session_id);
      if (!s) continue;
      if (!isShared && activeGymId && s.gym_id !== activeGymId) continue;

      const sets = (setsByCompletedExId.get(ce.id) ?? []).sort((a, b) => a.set_number - b.set_number);
      if (!sets.some((st) => st.is_completed && !st.is_skipped)) continue;

      const entry: RecentExerciseSession = {
        sessionId: s.id,
        recordedAt: s.completed_at ?? s.started_at,
        workoutDayName: s.workout_day_name_snapshot,
        sets: sets.map((st) => ({
          set_number: st.set_number,
          weight_kg: st.weight_kg,
          reps: st.reps,
          is_completed: st.is_completed,
          is_skipped: st.is_skipped,
        })),
      };

      const existing = map.get(ce.exercise_id);
      if (existing) existing.push(entry);
      else map.set(ce.exercise_id, [entry]);
    }

    for (const list of map.values()) {
      list.sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
    }

    return map;
  }, [activeSession, sessions, completedExercises, completedSets]);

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
                  {gyms.length > 0 && (
                    <>
                      <span>•</span>
                      <button
                        type="button"
                        onClick={() => setGymSwitchOpen(true)}
                        className="inline-flex items-center gap-1 text-[var(--accent)] font-semibold hover:underline cursor-pointer truncate max-w-[110px]"
                      >
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="truncate">{activeSession.gym_name_snapshot || 'Main Gym'}</span>
                      </button>
                    </>
                  )}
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
              const gymKey = resolveProgressionGymKey(ce.equipment_type_snapshot, activeSession.gym_id);
              const prog = progressionSettings.find(
                (p) => p.exercise_id === ce.exercise_id && p.gym_id === gymKey
              );
              const effectiveGoal = resolveEffectiveTrainingGoal({
                progression: prog,
                template: activeTemplate,
                preferences,
              });
              const exHistoryRows = progressionHistory.filter(
                (h) => h.exercise_id === ce.exercise_id && h.gym_id === gymKey
              );
              const plateauInfo = offlineSuggestionsEnabled
                ? detectExercisePlateau(
                    exHistoryRows,
                    prog?.current_target_weight_kg ?? ce.target_weight_kg_snapshot,
                    unit
                  )
                : null;
              const recents = recentSessionsByExerciseId.get(ce.exercise_id) ?? [];

              return (
                <ExerciseCard
                  key={ce.id}
                  exercise={ce}
                  index={idx}
                  totalExercises={activeSession.exercises.length}
                  progression={prog}
                  effectiveGoal={effectiveGoal}
                  plateauInfo={plateauInfo}
                  offlineSuggestionsEnabled={offlineSuggestionsEnabled}
                  aiCoachEnabled={aiCoachEnabled}
                  aiSuggestion={aiSuggestions[ce.id] ?? null}
                  aiLoading={Boolean(aiLoadingByEx[ce.id])}
                  aiError={aiErrorByEx[ce.id] ?? null}
                  recentSessions={recents}
                  gymName={activeSession.gym_name_snapshot || 'Main Gym'}
                  showGymScopeBadge={gyms.length > 1}
                  unit={unit}
                  onAskAi={async (targetCe) => {
                    if (!currentUser || !preferences) return;
                    setAiLoadingByEx((prev) => ({ ...prev, [targetCe.id]: true }));
                    setAiErrorByEx((prev) => {
                      const next = { ...prev };
                      delete next[targetCe.id];
                      return next;
                    });
                    try {
                      const suggestion = await requestAiExerciseSuggestion(
                        {
                          provider: preferences.ai_provider ?? 'gemini',
                          model: preferences.ai_model,
                          apiKey: getAiApiKey(currentUser.id),
                          proxyUrl: preferences.ai_proxy_url,
                        },
                        {
                          exerciseName: targetCe.exercise_name_snapshot,
                          muscleGroup: targetCe.primary_muscle_group_snapshot,
                          equipmentType: targetCe.equipment_type_snapshot,
                          trainingGoal: effectiveGoal,
                          unit,
                          prescribedSets: targetCe.prescribed_sets_count,
                          minReps: prog?.min_reps ?? preferences.default_min_reps,
                          maxReps: prog?.max_reps ?? preferences.default_max_reps,
                          weightIncrementKg:
                            prog?.weight_increment_kg ?? preferences.default_weight_increment_kg,
                          currentTargetWeightKg:
                            prog?.current_target_weight_kg ?? targetCe.target_weight_kg_snapshot,
                          currentTargetReps:
                            prog?.current_target_reps ?? targetCe.target_reps_snapshot,
                          offlineSuggestionsEnabled,
                          plateauHolds: plateauInfo?.consecutiveHolds ?? 0,
                          exerciseNotes: targetCe.notes || '',
                          sessionNotes: notesDraft || activeSession.notes || '',
                          recentSessions: recents.slice(0, 5).map((r) => ({
                            date: r.recordedAt,
                            sets: r.sets.map((st) => ({
                              setNumber: st.set_number,
                              weightKg: st.weight_kg,
                              reps: st.reps,
                              completed: st.is_completed,
                              skipped: st.is_skipped,
                              effort:
                                completedSets.find(
                                  (cs) =>
                                    cs.session_id === r.sessionId &&
                                    cs.exercise_id === targetCe.exercise_id &&
                                    cs.set_number === st.set_number
                                )?.effort ?? null,
                            })),
                          })),
                        }
                      );
                      setAiSuggestions((prev) => ({ ...prev, [targetCe.id]: suggestion }));
                    } catch (err) {
                      setAiErrorByEx((prev) => ({
                        ...prev,
                        [targetCe.id]:
                          err instanceof Error ? err.message : 'Unable to reach AI coach.',
                      }));
                    } finally {
                      setAiLoadingByEx((prev) => ({ ...prev, [targetCe.id]: false }));
                    }
                  }}
                  onApplyAiSuggestion={async (ceId, suggestion) => {
                    if (!currentUser) return;
                    await applyAiSuggestionToActiveExercise(currentUser.id, ceId, {
                      weight_kg: suggestion.recommended_weight_kg,
                      reps: suggestion.recommended_reps,
                    });
                    await refresh();
                    toast({
                      title: 'AI target applied',
                      description: 'Uncompleted sets updated.',
                      variant: 'success',
                    });
                  }}
                  onDismissAiSuggestion={(ceId) => {
                    setAiSuggestions((prev) => {
                      const next = { ...prev };
                      delete next[ceId];
                      return next;
                    });
                    setAiErrorByEx((prev) => {
                      const next = { ...prev };
                      delete next[ceId];
                      return next;
                    });
                  }}
                  onUpdateSet={async (setId, patch) => {
                    if (!currentUser) return;
                    const updated = await updateActiveSet(currentUser.id, setId, patch);
                    if (updated?.is_completed && !updated.is_warmup && patch.is_completed && preferences?.auto_start_rest_timer) {
                      restTimer.start(preferences.default_rest_seconds);
                    }
                    await refresh();
                  }}
                  onAddSet={async (ceId) => {
                    if (!currentUser) return;
                    await addSetToActiveExercise(currentUser.id, ceId, true);
                    await refresh();
                  }}
                  onGenerateWarmups={async (ceId, workingWeightKg) => {
                    if (!currentUser) return;
                    const warmups = generateWarmupSets(workingWeightKg, ce.equipment_type_snapshot, unit);
                    if (warmups.length === 0) {
                      toast({
                        title: 'Enter a working weight first',
                        description: 'Set your working weight above 0 to generate warm-up ramp sets.',
                      });
                      return;
                    }
                    await applyWarmupSetsToActiveExercise(currentUser.id, ceId, warmups);
                    await refresh();
                    toast({
                      title: `${warmups.length} warm-up set${warmups.length === 1 ? '' : 's'} added`,
                      description: 'Warm-ups are marked W and excluded from progression & PRs.',
                      variant: 'success',
                    });
                  }}
                  onClearWarmups={async (ceId) => {
                    if (!currentUser) return;
                    await clearWarmupSetsFromActiveExercise(currentUser.id, ceId);
                    await refresh();
                    toast({ title: 'Warm-up sets cleared' });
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
                  onSwapExercise={(ex) => setSwapTarget(ex)}
                  onRevertSwap={async (ceId) => {
                    if (!currentUser) return;
                    await revertSwappedExerciseInActiveSession(currentUser.id, ceId);
                    await refresh();
                    toast({ title: 'Reverted to default exercise' });
                  }}
                  onMakeSwapPermanent={async (ceId) => {
                    if (!currentUser) return;
                    await makeSwappedExercisePermanent(currentUser.id, ceId);
                    await refresh();
                    toast({
                      title: 'Split updated permanently',
                      description: 'This exercise is now the default for this workout block.',
                      variant: 'success',
                    });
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

      <ExercisePickerModal
        open={Boolean(swapTarget)}
        onClose={() => setSwapTarget(null)}
        title={`Swap ${swapTarget?.exercise_name_snapshot ?? 'Exercise'}`}
        description="Choose a replacement with its own weight and progression history"
        showSetConfig={false}
        initialMuscleFilter={swapTarget?.primary_muscle_group_snapshot ?? 'All'}
        excludeExerciseId={swapTarget?.exercise_id ?? null}
        showPermanentSwapOption={Boolean(activeSession?.workout_day_id)}
        permanentSwapLabel={`Update "${activeSession?.workout_day_name_snapshot ?? 'split'}" permanently`}
        onSelect={async ({ exercise, makePermanent }) => {
          if (!currentUser || !swapTarget) return;
          const hasLogged = swapTarget.sets.some((s) => s.is_completed);
          if (hasLogged) {
            setPendingSwap({ exercise, makePermanent });
            return;
          }
          await swapExerciseInActiveSession(currentUser.id, swapTarget.id, exercise.id, makePermanent);
          await refresh();
          toast({
            title: makePermanent ? 'Exercise replaced permanently' : 'Exercise swapped for today',
            description: makePermanent
              ? `${exercise.name} is now the default in this split.`
              : `${exercise.name} loaded with its own weight & progression.`,
            variant: 'success',
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingSwap && swapTarget)}
        onClose={() => setPendingSwap(null)}
        onConfirm={async () => {
          if (!currentUser || !swapTarget || !pendingSwap) return;
          await swapExerciseInActiveSession(
            currentUser.id,
            swapTarget.id,
            pendingSwap.exercise.id,
            pendingSwap.makePermanent
          );
          await refresh();
          toast({
            title: pendingSwap.makePermanent ? 'Exercise replaced permanently' : 'Exercise swapped for today',
            description: `${pendingSwap.exercise.name} loaded.`,
            variant: 'success',
          });
          setPendingSwap(null);
        }}
        title="Replace logged sets?"
        message={`${swapTarget?.exercise_name_snapshot ?? 'This exercise'} already has completed sets. Swapping to ${pendingSwap?.exercise.name ?? 'the replacement'} will reset those sets for the new movement.`}
        confirmLabel="Swap Anyway"
        destructive
      />

      <Modal
        open={gymSwitchOpen && Boolean(activeSession)}
        onClose={() => setGymSwitchOpen(false)}
        title="Switch Session Gym"
        description="Cable & machine targets refresh to the selected gym. Dumbbell & Barbell lifts stay shared across all gyms."
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-2">
          {gyms.map((g) => {
            const isCurr = activeSession?.gym_id === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={async () => {
                  if (!currentUser || !activeSession) return;
                  await switchActiveSessionGym(currentUser.id, activeSession.id, g.id);
                  await refresh();
                  setGymSwitchOpen(false);
                  toast({
                    title: `Switched to ${g.name}`,
                    description: 'Machine & cable targets updated; Dumbbell & Barbell remain shared.',
                    variant: 'success',
                  });
                }}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isCurr
                    ? 'bg-[var(--accent-soft)] border-[rgba(200,241,53,0.4)] text-[var(--text)]'
                    : 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="h-4 w-4 text-[var(--accent)] shrink-0" />
                  <span className="font-semibold text-sm truncate">{g.name}</span>
                </div>
                {isCurr && <Badge variant="accent">Active</Badge>}
              </button>
            );
          })}
          {gyms.length <= 1 && (
            <p className="text-xs text-[var(--text-dim)] pt-2">
              Add another gym in <strong>Profile → My Gyms</strong> to track separate machine/cable weights.
            </p>
          )}
        </div>
      </Modal>

      <ExerciseSettingsModal
        open={settingsModal.open}
        onClose={() => setSettingsModal((s) => ({ ...s, open: false }))}
        exerciseId={settingsModal.exerciseId}
        exerciseName={settingsModal.name}
        gymId={activeSession?.gym_id ?? null}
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
