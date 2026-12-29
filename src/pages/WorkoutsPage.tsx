import React, { useMemo, useState } from 'react';
import {
  Plus,
  Play,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  Edit3,
  Moon,
  Dumbbell,
  ArrowRightLeft,
  Check,
  Sparkles,
  Sliders,
  BookOpen,
} from 'lucide-react';
import {
  Card,
  Button,
  Badge,
  Modal,
  Input,
  Label,
  Select,
  Textarea,
  ConfirmDialog,
  EmptyState,
} from '../components/ui/primitives';
import { ExercisePickerModal } from '../components/workout/ExercisePickerModal';
import { ExerciseSettingsModal } from '../components/workout/ExerciseSettingsModal';
import { ExerciseLibraryPage } from './ExerciseLibraryPage';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  addExerciseToWorkoutDay,
  addWorkoutDay,
  createTemplateFromBlueprint,
  createWorkoutTemplate,
  deleteWorkoutDay,
  deleteWorkoutTemplate,
  duplicateWorkoutDay,
  moveWorkoutExerciseToDay,
  removeWorkoutExercise,
  reorderWorkoutDays,
  reorderWorkoutExercises,
  setActiveWorkoutTemplate,
  setTemplateCycleCursor,
  startWorkoutSession,
  updateWorkoutDay,
  updateWorkoutExercise,
  updateWorkoutTemplate,
} from '../db/repository';
import { STARTER_BLUEPRINTS } from '../data/starter-blueprints';
import { resolveCycleState } from '../lib/cycle-engine';
import { isExerciseSharedAcrossGyms, resolveProgressionGymKey } from '../lib/gym-scope';
import { TRAINING_GOAL_LIST, TRAINING_GOAL_PRESETS } from '../lib/training-goals';
import { formatTargetPattern } from '../lib/utils';
import type { TrainingGoal, WorkoutDay, WorkoutDayType, WorkoutExercise, WorkoutTemplate } from '../types/domain';

export const WorkoutsPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const {
    preferences,
    templates,
    days,
    workoutExercises,
    exercises,
    progressionSettings,
    activeSession,
    refresh,
    navigate,
    toast,
  } = useAppStore();

  const unit = preferences?.weight_unit ?? 'kg';
  const [subTab, setSubTab] = useState<'splits' | 'library'>('splits');

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === preferences?.active_template_id) ?? templates.find((t) => t.is_active) ?? templates[0] ?? null,
    [templates, preferences]
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const viewingTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? activeTemplate,
    [templates, selectedTemplateId, activeTemplate]
  );

  const templateDays = useMemo(
    () =>
      viewingTemplate
        ? days.filter((d) => d.template_id === viewingTemplate.id).sort((a, b) => a.order_index - b.order_index)
        : [],
    [viewingTemplate, days]
  );

  const cycle = useMemo(() => resolveCycleState(viewingTemplate, templateDays), [viewingTemplate, templateDays]);
  const exMap = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const activeGymId = preferences?.active_gym_id ?? null;

  // Modals
  const [templateModal, setTemplateModal] = useState<{ open: boolean; editing: WorkoutTemplate | null }>({ open: false, editing: null });
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplGoal, setTplGoal] = useState<string>('inherit');

  const [dayModal, setDayModal] = useState<{ open: boolean; editing: WorkoutDay | null }>({ open: false, editing: null });
  const [dayName, setDayName] = useState('');
  const [dayType, setDayType] = useState<WorkoutDayType>('workout');
  const [dayNotes, setDayNotes] = useState('');

  const [pickerDayId, setPickerDayId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<WorkoutExercise | null>(null);
  const [moveDestDayId, setMoveDestDayId] = useState('');

  const [deleteTemplateTarget, setDeleteTemplateTarget] = useState<WorkoutTemplate | null>(null);
  const [deleteDayTarget, setDeleteDayTarget] = useState<WorkoutDay | null>(null);
  const [blueprintOpen, setBlueprintOpen] = useState(false);

  const [settingsModal, setSettingsModal] = useState<{ open: boolean; exerciseId: string | null; name: string }>({
    open: false,
    exerciseId: null,
    name: '',
  });

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !tplName.trim()) return;
    if (templateModal.editing) {
      await updateWorkoutTemplate(currentUser.id, templateModal.editing.id, {
        name: tplName,
        description: tplDesc,
        training_goal: tplGoal === 'inherit' ? null : (tplGoal as TrainingGoal),
      });
      toast({ title: 'Split updated', variant: 'success' });
    } else {
      const created = await createWorkoutTemplate(currentUser.id, {
        name: tplName,
        description: tplDesc,
        training_goal: tplGoal === 'inherit' ? null : (tplGoal as TrainingGoal),
        setActive: true,
      });
      setSelectedTemplateId(created.id);
      toast({ title: 'Split created', description: 'Now add your training blocks.', variant: 'success' });
    }
    await refresh();
    setTemplateModal({ open: false, editing: null });
  };

  const handleSaveDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !viewingTemplate || !dayName.trim()) return;
    if (dayModal.editing) {
      await updateWorkoutDay(currentUser.id, dayModal.editing.id, {
        name: dayName,
        day_type: dayType,
        notes: dayNotes,
      });
      toast({ title: 'Block updated', variant: 'success' });
    } else {
      await addWorkoutDay(currentUser.id, viewingTemplate.id, {
        name: dayName,
        day_type: dayType,
        notes: dayNotes,
      });
      toast({ title: 'Block added', variant: 'success' });
    }
    await refresh();
    setDayModal({ open: false, editing: null });
  };

  const handleReorderDay = async (index: number, delta: -1 | 1) => {
    if (!currentUser || !viewingTemplate) return;
    const ids = templateDays.map((d) => d.id);
    const swap = index + delta;
    if (swap < 0 || swap >= ids.length) return;
    [ids[index], ids[swap]] = [ids[swap], ids[index]];
    await reorderWorkoutDays(currentUser.id, viewingTemplate.id, ids);
    await refresh();
  };

  const handleReorderExercise = async (dayId: string, dayWes: WorkoutExercise[], index: number, delta: -1 | 1) => {
    if (!currentUser) return;
    const ids = dayWes.map((x) => x.id);
    const swap = index + delta;
    if (swap < 0 || swap >= ids.length) return;
    [ids[index], ids[swap]] = [ids[swap], ids[index]];
    await reorderWorkoutExercises(currentUser.id, dayId, ids);
    await refresh();
  };

  const handleStartBlock = async (day: WorkoutDay) => {
    if (!currentUser || !viewingTemplate) return;
    if (activeSession) {
      navigate('active-workout');
      return;
    }
    await startWorkoutSession(currentUser.id, {
      templateId: viewingTemplate.id,
      workoutDayId: day.id,
      customName: day.name,
    });
    await refresh();
    navigate('active-workout');
  };

  const allOtherWorkoutDays = useMemo(() => {
    const tMap = new Map(templates.map((t) => [t.id, t.name]));
    return days
      .filter((d) => d.day_type === 'workout' && d.id !== moveTarget?.workout_day_id)
      .map((d) => ({ ...d, templateName: tMap.get(d.template_id) ?? 'Split' }));
  }, [days, templates, moveTarget]);

  return (
    <div className="space-y-6 min-w-0 max-w-full animate-fade-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
            Workouts
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            Custom training splits, flexible cycles & searchable exercise library
          </p>
        </div>

        <div className="flex gap-1.5 p-1 rounded-xl bg-[var(--surface)] border border-[var(--border)] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('splits')}
            className={`h-9 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'splits' ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Dumbbell className="h-3.5 w-3.5" /> Splits & Cycles
          </button>
          <button
            type="button"
            onClick={() => setSubTab('library')}
            className={`h-9 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'library' ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Exercise Library
          </button>
        </div>
      </div>

      {subTab === 'library' ? (
        <ExerciseLibraryPage embedded />
      ) : (
        <div className="space-y-5">
          {/* Action bar & template selector */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                setTplName('');
                setTplDesc('');
                setTplGoal('inherit');
                setTemplateModal({ open: true, editing: null });
              }}
            >
              <Plus className="h-4 w-4" /> New Split
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setBlueprintOpen(true)}>
              <Sparkles className="h-4 w-4 text-[var(--accent)]" /> Starter Blueprints
            </Button>
          </div>

          {templates.length === 0 ? (
            <EmptyState
              icon={<Dumbbell className="h-6 w-6" />}
              title="No workout splits yet"
              description="Create a completely custom split of any length (3 days, 4 days, 5 days, 7+ days with rest blocks) — or optionally copy an editable starter blueprint."
              action={
                <div className="flex flex-wrap gap-2 justify-center">
                  <Button onClick={() => { setTplName(''); setTplDesc(''); setTplGoal('inherit'); setTemplateModal({ open: true, editing: null }); }}>
                    <Plus className="h-4 w-4" /> Create Custom Split
                  </Button>
                  <Button variant="secondary" onClick={() => setBlueprintOpen(true)}>
                    <Sparkles className="h-4 w-4" /> Browse Blueprints
                  </Button>
                </div>
              }
            />
          ) : (
            <>
              {/* Split selector pills */}
              <div className="flex gap-2 overflow-x-auto pb-1 min-w-0 max-w-full">
                {templates.map((t) => {
                  const isSelected = viewingTemplate?.id === t.id;
                  const count = days.filter((d) => d.template_id === t.id).length;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(t.id)}
                      className={`shrink-0 px-4 py-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent-soft)] border-[rgba(200,241,53,0.4)] text-[var(--text)]'
                          : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm">{t.name}</span>
                        {t.is_active && <Badge variant="accent">Active</Badge>}
                      </div>
                      <div className="text-[11px] opacity-75 mt-0.5">{count} block{count === 1 ? '' : 's'}</div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Template Details & Blocks */}
              {viewingTemplate && (
                <div className="space-y-4">
                  <Card className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-display text-xl font-bold text-[var(--text)]">{viewingTemplate.name}</h2>
                        {viewingTemplate.is_active && <Badge variant="accent">Active Cycle</Badge>}
                        <Badge variant="muted">{templateDays.length}-block cycle</Badge>
                        {viewingTemplate.training_goal && (
                          <Badge variant="info">{TRAINING_GOAL_PRESETS[viewingTemplate.training_goal].shortLabel}</Badge>
                        )}
                      </div>
                      {viewingTemplate.description && (
                        <p className="text-xs text-[var(--text-muted)] mt-1">{viewingTemplate.description}</p>
                      )}
                      {cycle.currentDay && (
                        <p className="text-xs text-[var(--accent)] font-semibold mt-1.5">
                          Next scheduled block: {cycle.currentDay.name} ({cycle.completedBlocksLabel})
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      {!viewingTemplate.is_active && (
                        <Button
                          size="sm"
                          onClick={async () => {
                            if (!currentUser) return;
                            await setActiveWorkoutTemplate(currentUser.id, viewingTemplate.id);
                            await refresh();
                            toast({
                              title: 'Active split switched',
                              description: `${viewingTemplate.name} is now active. All exercise history & progression remain intact.`,
                              variant: 'success',
                            });
                          }}
                        >
                          <Check className="h-4 w-4" /> Set Active
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setDayName('');
                          setDayType('workout');
                          setDayNotes('');
                          setDayModal({ open: true, editing: null });
                        }}
                      >
                        <Plus className="h-4 w-4" /> Add Block
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Edit split"
                        onClick={() => {
                          setTplName(viewingTemplate.name);
                          setTplDesc(viewingTemplate.description);
                          setTplGoal(viewingTemplate.training_goal ?? 'inherit');
                          setTemplateModal({ open: true, editing: viewingTemplate });
                        }}
                      >
                        <Edit3 className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Delete split"
                        onClick={() => setDeleteTemplateTarget(viewingTemplate)}
                      >
                        <Trash2 className="h-4 w-4 text-[#f87171]" />
                      </Button>
                    </div>
                  </Card>

                  {templateDays.length === 0 ? (
                    <EmptyState
                      icon={<Plus className="h-6 w-6" />}
                      title="Add your first training block"
                      description="Add Push, Pull, Legs, Upper, Lower, Arms + Core, or Rest blocks in any order you prefer."
                      action={
                        <div className="flex gap-2">
                          <Button
                            onClick={() => {
                              setDayName('');
                              setDayType('workout');
                              setDayNotes('');
                              setDayModal({ open: true, editing: null });
                            }}
                          >
                            <Plus className="h-4 w-4" /> Add Workout Block
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={async () => {
                              if (!currentUser) return;
                              await addWorkoutDay(currentUser.id, viewingTemplate.id, { name: 'Rest', day_type: 'rest' });
                              await refresh();
                            }}
                          >
                            <Moon className="h-4 w-4" /> Add Rest Day
                          </Button>
                        </div>
                      }
                    />
                  ) : (
                    <div className="space-y-3">
                      {templateDays.map((day, dIdx) => {
                        const dayWes = workoutExercises
                          .filter((we) => we.workout_day_id === day.id)
                          .sort((a, b) => a.order_index - b.order_index);
                        const isNext = cycle.currentDay?.id === day.id;

                        return (
                          <Card
                            key={day.id}
                            className={`overflow-hidden ${isNext ? 'border-[rgba(200,241,53,0.35)]' : ''}`}
                          >
                            {/* Block Header */}
                            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-2)]/40">
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`h-9 w-9 rounded-xl font-display font-bold text-sm flex items-center justify-center shrink-0 ${
                                    day.day_type === 'rest'
                                      ? 'bg-[rgba(56,189,248,0.14)] text-[#38bdf8]'
                                      : isNext
                                      ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                                      : 'bg-[var(--surface-2)] text-[var(--text-muted)] border border-[var(--border)]'
                                  }`}
                                >
                                  {day.day_type === 'rest' ? <Moon className="h-4 w-4" /> : dIdx + 1}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className="font-display font-bold text-base text-[var(--text)] truncate">
                                      {day.name}
                                    </h3>
                                    {isNext && <Badge variant="accent">Next in Cycle</Badge>}
                                    {day.day_type === 'rest' && <Badge variant="info">Rest Day</Badge>}
                                  </div>
                                  <div className="text-xs text-[var(--text-muted)]">
                                    {day.day_type === 'rest'
                                      ? 'Scheduled recovery block'
                                      : `${dayWes.length} exercise${dayWes.length === 1 ? '' : 's'} • ${dayWes.reduce((a, b) => a + b.target_sets, 0)} sets`}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 flex-wrap shrink-0">
                                {!isNext && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={async () => {
                                      if (!currentUser) return;
                                      await setTemplateCycleCursor(currentUser.id, viewingTemplate.id, day.id);
                                      await refresh();
                                      toast({ title: `Cycle pointer set to ${day.name}` });
                                    }}
                                  >
                                    Set Next
                                  </Button>
                                )}
                                {day.day_type === 'workout' && (
                                  <Button variant="primary" size="sm" onClick={() => handleStartBlock(day)}>
                                    <Play className="h-3.5 w-3.5 fill-current" /> Start
                                  </Button>
                                )}
                                <button
                                  type="button"
                                  disabled={dIdx === 0}
                                  onClick={() => handleReorderDay(dIdx, -1)}
                                  aria-label="Move block up"
                                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowUp className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={dIdx === templateDays.length - 1}
                                  onClick={() => handleReorderDay(dIdx, 1)}
                                  aria-label="Move block down"
                                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowDown className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!currentUser) return;
                                    await duplicateWorkoutDay(currentUser.id, day.id);
                                    await refresh();
                                    toast({ title: 'Block duplicated', variant: 'success' });
                                  }}
                                  aria-label="Duplicate block"
                                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--surface-2)] cursor-pointer"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDayName(day.name);
                                    setDayType(day.day_type);
                                    setDayNotes(day.notes);
                                    setDayModal({ open: true, editing: day });
                                  }}
                                  aria-label="Edit block"
                                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteDayTarget(day)}
                                  aria-label="Delete block"
                                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[#f87171] hover:bg-[rgba(239,68,68,0.1)] cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Exercises in Block */}
                            {day.day_type === 'workout' && (
                              <div className="p-3 sm:p-4 space-y-2">
                                {dayWes.length === 0 ? (
                                  <p className="text-xs text-[var(--text-dim)] text-center py-3">
                                    No exercises in this block yet.
                                  </p>
                                ) : (
                                  dayWes.map((we, eIdx) => {
                                    const ex = exMap.get(we.exercise_id);
                                    if (!ex) return null;
                                    const gymKey = resolveProgressionGymKey(ex.equipment_type, activeGymId);
                                    const prog = progressionSettings.find(
                                      (p) => p.exercise_id === we.exercise_id && p.gym_id === gymKey
                                    );
                                    const targetW = prog?.current_target_weight_kg ?? prog?.starting_weight_kg;
                                    const targetR = prog?.current_target_reps ?? prog?.min_reps ?? 8;

                                    return (
                                      <div
                                        key={we.id}
                                        className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <button
                                              type="button"
                                              onClick={() => navigate('exercise-detail', { exerciseId: ex.id })}
                                              className="font-semibold text-sm text-[var(--text)] hover:text-[var(--accent)] text-left cursor-pointer"
                                            >
                                              {ex.name}
                                            </button>
                                            {isExerciseSharedAcrossGyms(ex.equipment_type) && (
                                              <Badge variant="muted">Shared</Badge>
                                            )}
                                          </div>
                                          <div className="text-xs text-[var(--text-muted)] flex items-center gap-2 flex-wrap mt-0.5 tabular-nums">
                                            <span>{ex.primary_muscle_group}</span>
                                            <span>•</span>
                                            <span className="text-[var(--accent)] font-semibold">
                                              {targetW !== null && targetW !== undefined && (targetW > 0 || prog?.starting_weight_kg === 0 || prog?.manual_override)
                                                ? formatTargetPattern(targetW, targetR, we.target_sets, unit)
                                                : `${we.target_sets} sets × ${targetR} reps`}
                                            </span>
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                                          <label className="text-[10px] font-bold uppercase text-[var(--text-dim)] flex items-center gap-1">
                                            Sets
                                            <input
                                              type="number"
                                              min={1}
                                              max={20}
                                              value={we.target_sets}
                                              onChange={async (e) => {
                                                if (!currentUser) return;
                                                const v = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                                                await updateWorkoutExercise(currentUser.id, we.id, { target_sets: v });
                                                await refresh();
                                              }}
                                              className="w-12 h-8 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-center text-xs font-bold tabular-nums text-[var(--text)]"
                                            />
                                          </label>
                                          <button
                                            type="button"
                                            onClick={() => setSettingsModal({ open: true, exerciseId: ex.id, name: ex.name })}
                                            title="Progression settings"
                                            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--surface)] cursor-pointer"
                                          >
                                            <Sliders className="h-3.5 w-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={eIdx === 0}
                                            onClick={() => handleReorderExercise(day.id, dayWes, eIdx, -1)}
                                            aria-label="Move exercise up"
                                            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface)] disabled:opacity-25 cursor-pointer"
                                          >
                                            <ArrowUp className="h-3.5 w-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={eIdx === dayWes.length - 1}
                                            onClick={() => handleReorderExercise(day.id, dayWes, eIdx, 1)}
                                            aria-label="Move exercise down"
                                            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface)] disabled:opacity-25 cursor-pointer"
                                          >
                                            <ArrowDown className="h-3.5 w-3.5" />
                                          </button>
                                          {allOtherWorkoutDays.length > 0 && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setMoveTarget(we);
                                                const firstOther = days.find((d) => d.day_type === 'workout' && d.id !== we.workout_day_id);
                                                setMoveDestDayId(firstOther?.id ?? '');
                                              }}
                                              title="Move to another block"
                                              aria-label="Move exercise to another block"
                                              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--info)] hover:bg-[var(--surface)] cursor-pointer"
                                            >
                                              <ArrowRightLeft className="h-3.5 w-3.5" />
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              if (!currentUser) return;
                                              await removeWorkoutExercise(currentUser.id, we.id);
                                              await refresh();
                                            }}
                                            aria-label="Remove exercise"
                                            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[#f87171] hover:bg-[rgba(239,68,68,0.1)] cursor-pointer"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })
                                )}

                                <button
                                  type="button"
                                  onClick={() => setPickerDayId(day.id)}
                                  className="w-full h-10 rounded-xl border border-dashed border-[var(--border-strong)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  <Plus className="h-4 w-4" /> Add Exercise to {day.name}
                                </button>
                              </div>
                            )}
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Template Modal */}
      <Modal
        open={templateModal.open}
        onClose={() => setTemplateModal({ open: false, editing: null })}
        title={templateModal.editing ? 'Edit Workout Split' : 'Create Workout Split'}
        description="Name your split — you can add unlimited training or rest blocks"
      >
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <div>
            <Label>Split Name</Label>
            <Input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="e.g., PPLUL, Upper/Lower, Custom 6-Block" required autoFocus />
          </div>
          <div>
            <Label>Description (Optional)</Label>
            <Textarea value={tplDesc} onChange={(e) => setTplDesc(e.target.value)} placeholder="Goal, focus, or rotation notes..." />
          </div>
          <div>
            <Label>Training Goal (Optional)</Label>
            <Select value={tplGoal} onChange={(e) => setTplGoal(e.target.value)}>
              <option value="inherit">Use Global Default</option>
              {TRAINING_GOAL_LIST.map((g) => (
                <option key={g} value={g}>
                  {TRAINING_GOAL_PRESETS[g].label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTemplateModal({ open: false, editing: null })}>Cancel</Button>
            <Button type="submit">{templateModal.editing ? 'Save Changes' : 'Create Split'}</Button>
          </div>
        </form>
      </Modal>

      {/* Block Modal */}
      <Modal
        open={dayModal.open}
        onClose={() => setDayModal({ open: false, editing: null })}
        title={dayModal.editing ? 'Edit Block' : 'Add Training Block'}
        description="Training cycles can be any length and do not rely on weekdays"
      >
        <form onSubmit={handleSaveDay} className="space-y-4">
          <div>
            <Label>Block Type</Label>
            <Select value={dayType} onChange={(e) => setDayType(e.target.value as WorkoutDayType)}>
              <option value="workout">Workout Day</option>
              <option value="rest">Rest Day</option>
            </Select>
          </div>
          <div>
            <Label>Block Name</Label>
            <Input
              value={dayName}
              onChange={(e) => setDayName(e.target.value)}
              placeholder={dayType === 'rest' ? 'Rest & Recovery' : 'e.g., Push, Pull, Legs, Arms + Core'}
              required
              autoFocus
            />
          </div>
          <div>
            <Label>Notes (Optional)</Label>
            <Textarea value={dayNotes} onChange={(e) => setDayNotes(e.target.value)} placeholder="Focus muscles or recovery ideas..." />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDayModal({ open: false, editing: null })}>Cancel</Button>
            <Button type="submit">{dayModal.editing ? 'Save Block' : 'Add Block'}</Button>
          </div>
        </form>
      </Modal>

      {/* Move Exercise Between Blocks Modal */}
      <Modal
        open={Boolean(moveTarget)}
        onClose={() => setMoveTarget(null)}
        title="Move Exercise to Block"
        description="Progression history stays attached to the exercise automatically"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!currentUser || !moveTarget || !moveDestDayId) return;
            await moveWorkoutExerciseToDay(currentUser.id, moveTarget.id, moveDestDayId);
            await refresh();
            toast({ title: 'Exercise moved', description: 'Progression data preserved.', variant: 'success' });
            setMoveTarget(null);
          }}
          className="space-y-4"
        >
          <div>
            <Label>Destination Block</Label>
            <Select value={moveDestDayId} onChange={(e) => setMoveDestDayId(e.target.value)} required>
              {allOtherWorkoutDays.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.templateName} — {d.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMoveTarget(null)}>Cancel</Button>
            <Button type="submit">Move Exercise</Button>
          </div>
        </form>
      </Modal>

      {/* Optional Starter Blueprints Modal */}
      <Modal
        open={blueprintOpen}
        onClose={() => setBlueprintOpen(false)}
        title="Optional Starter Blueprints"
        description="Copy any blueprint into a fully editable split with zero fake workout history"
      >
        <div className="space-y-3">
          {STARTER_BLUEPRINTS.map((bp) => (
            <Card key={bp.id} className="p-4 space-y-2.5 bg-[var(--surface-2)]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-sm text-[var(--text)]">{bp.name}</h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">{bp.summary}</p>
                </div>
                <Badge variant="accent">{bp.cycleLabel}</Badge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {bp.days.map((d, i) => (
                  <Badge key={i} variant={d.dayType === 'rest' ? 'info' : 'muted'}>
                    {d.name}
                  </Badge>
                ))}
              </div>
              <Button
                size="sm"
                className="w-full"
                onClick={async () => {
                  if (!currentUser) return;
                  const tpl = await createTemplateFromBlueprint(currentUser.id, bp.id);
                  setSelectedTemplateId(tpl.id);
                  await refresh();
                  setBlueprintOpen(false);
                  toast({ title: `Created ${bp.name}`, description: 'You can customize every block and exercise.', variant: 'success' });
                }}
              >
                Use Editable Blueprint
              </Button>
            </Card>
          ))}
        </div>
      </Modal>

      <ExercisePickerModal
        open={Boolean(pickerDayId)}
        onClose={() => setPickerDayId(null)}
        onSelect={async ({ exercise, targetSets, startingWeightKg }) => {
          if (!currentUser || !viewingTemplate || !pickerDayId) return;
          await addExerciseToWorkoutDay(currentUser.id, {
            templateId: viewingTemplate.id,
            workoutDayId: pickerDayId,
            exerciseId: exercise.id,
            targetSets,
            startingWeightKg,
          });
          await refresh();
          toast({ title: 'Exercise added', description: exercise.name, variant: 'success' });
        }}
      />

      <ExerciseSettingsModal
        open={settingsModal.open}
        onClose={() => setSettingsModal((s) => ({ ...s, open: false }))}
        exerciseId={settingsModal.exerciseId}
        exerciseName={settingsModal.name}
        gymId={activeGymId}
      />

      <ConfirmDialog
        open={Boolean(deleteTemplateTarget)}
        onClose={() => setDeleteTemplateTarget(null)}
        onConfirm={async () => {
          if (!currentUser || !deleteTemplateTarget) return;
          await deleteWorkoutTemplate(currentUser.id, deleteTemplateTarget.id);
          setSelectedTemplateId(null);
          await refresh();
          toast({ title: 'Split deleted', description: 'Past workout history and progression remain intact.' });
        }}
        title={`Delete ${deleteTemplateTarget?.name ?? 'split'}?`}
        message="Deleting a split removes its template blocks, but never deletes completed workouts, personal records, or exercise progression history."
        confirmLabel="Delete Split"
        destructive
      />

      <ConfirmDialog
        open={Boolean(deleteDayTarget)}
        onClose={() => setDeleteDayTarget(null)}
        onConfirm={async () => {
          if (!currentUser || !deleteDayTarget) return;
          await deleteWorkoutDay(currentUser.id, deleteDayTarget.id);
          await refresh();
          toast({ title: 'Block removed', description: 'Exercise history and progression were preserved.' });
        }}
        title={`Delete ${deleteDayTarget?.name ?? 'block'}?`}
        message="This removes the block from your split. Past completed workout records are preserved."
        confirmLabel="Delete Block"
        destructive
      />
    </div>
  );
};
