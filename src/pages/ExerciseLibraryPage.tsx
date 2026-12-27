import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Dumbbell,
  Edit3,
  Trash2,
  ChevronRight,
  Sliders,
} from 'lucide-react';
import {
  Card,
  Button,
  Input,
  Badge,
  Modal,
  Label,
  Select,
  Textarea,
  ConfirmDialog,
} from '../components/ui/primitives';
import {
  MUSCLE_GROUPS,
  EQUIPMENT_TYPES,
  type EquipmentType,
  type Exercise,
  type MuscleGroup,
} from '../types/domain';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  addExerciseToWorkoutDay,
  createCustomExercise,
  deleteCustomExercise,
  updateCustomExercise,
} from '../db/repository';
import { customExerciseSchema } from '../lib/validation';
import { ExerciseSettingsModal } from '../components/workout/ExerciseSettingsModal';

export const ExerciseLibraryPage: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const { exercises, templates, days, refresh, navigate, toast } = useAppStore();

  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | 'All'>('All');
  const [showCustomOnly, setShowCustomOnly] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [formName, setFormName] = useState('');
  const [formPrimary, setFormPrimary] = useState<MuscleGroup>('Chest');
  const [formSecondary, setFormSecondary] = useState<MuscleGroup[]>([]);
  const [formEquipment, setFormEquipment] = useState<EquipmentType>('Dumbbell');
  const [formDesc, setFormDesc] = useState('');
  const [formInstr, setFormInstr] = useState('');
  const [formImg, setFormImg] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Exercise | null>(null);
  const [addToSplitTarget, setAddToSplitTarget] = useState<Exercise | null>(null);
  const [selectedDayId, setSelectedDayId] = useState('');
  const [selectedSets, setSelectedSets] = useState('3');

  const [settingsModal, setSettingsModal] = useState<{ open: boolean; exerciseId: string | null; name: string }>({
    open: false,
    exerciseId: null,
    name: '',
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (showCustomOnly && !ex.is_custom) return false;
      if (muscleFilter !== 'All' && ex.primary_muscle_group !== muscleFilter) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.primary_muscle_group.toLowerCase().includes(q) ||
        ex.secondary_muscle_groups.some((s) => s.toLowerCase().includes(q)) ||
        ex.equipment_type.toLowerCase().includes(q)
      );
    });
  }, [exercises, query, muscleFilter, showCustomOnly]);

  const workoutDaysAvailable = useMemo(() => {
    const tMap = new Map(templates.map((t) => [t.id, t.name]));
    return days
      .filter((d) => d.day_type === 'workout')
      .map((d) => ({ ...d, templateName: tMap.get(d.template_id) ?? 'Split' }));
  }, [templates, days]);

  const openCreate = () => {
    setEditing(null);
    setFormName('');
    setFormPrimary('Chest');
    setFormSecondary([]);
    setFormEquipment('Dumbbell');
    setFormDesc('');
    setFormInstr('');
    setFormImg('');
    setFormErr(null);
    setEditorOpen(true);
  };

  const openEdit = (ex: Exercise) => {
    setEditing(ex);
    setFormName(ex.name);
    setFormPrimary(ex.primary_muscle_group);
    setFormSecondary(ex.secondary_muscle_groups);
    setFormEquipment(ex.equipment_type);
    setFormDesc(ex.description);
    setFormInstr(ex.instructions);
    setFormImg(ex.image_url ?? '');
    setFormErr(null);
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setFormErr(null);
    const parsed = customExerciseSchema.safeParse({
      name: formName,
      primary_muscle_group: formPrimary,
      secondary_muscle_groups: formSecondary.filter((m) => m !== formPrimary),
      equipment_type: formEquipment,
      description: formDesc,
      instructions: formInstr,
      image_url: formImg,
    });
    if (!parsed.success) {
      setFormErr(parsed.error.issues[0]?.message ?? 'Invalid input');
      return;
    }
    try {
      if (editing) {
        await updateCustomExercise(currentUser.id, editing.id, {
          ...parsed.data,
          image_url: parsed.data.image_url || null,
        });
        toast({ title: 'Exercise updated', description: parsed.data.name, variant: 'success' });
      } else {
        await createCustomExercise(currentUser.id, {
          ...parsed.data,
          image_url: parsed.data.image_url || null,
        });
        toast({ title: 'Custom exercise added', description: parsed.data.name, variant: 'success' });
      }
      await refresh();
      setEditorOpen(false);
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Unable to save exercise');
    }
  };

  const handleDelete = async () => {
    if (!currentUser || !deleteTarget) return;
    await deleteCustomExercise(currentUser.id, deleteTarget.id);
    await refresh();
    toast({ title: 'Custom exercise deleted', description: 'Historical workout logs remain intact.' });
  };

  const handleAddToBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !addToSplitTarget || !selectedDayId) return;
    const day = days.find((d) => d.id === selectedDayId);
    if (!day) return;
    await addExerciseToWorkoutDay(currentUser.id, {
      templateId: day.template_id,
      workoutDayId: day.id,
      exerciseId: addToSplitTarget.id,
      targetSets: Math.max(1, Number(selectedSets) || 3),
    });
    await refresh();
    toast({ title: 'Added to workout block', description: `${addToSplitTarget.name} → ${day.name}`, variant: 'success' });
    setAddToSplitTarget(null);
  };

  return (
    <div className={embedded ? 'space-y-4 min-w-0 max-w-full' : 'space-y-6 min-w-0 max-w-full animate-fade-up'}>
      {!embedded && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
              Exercise Library
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-0.5">
              {exercises.length} exercises organized across all 11 muscle groups
            </p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Custom Exercise
          </Button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-[var(--text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, muscle, or equipment..."
            className="pl-10"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowCustomOnly((v) => !v)}
            className={`h-11 px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              showCustomOnly
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[rgba(200,241,53,0.3)]'
                : 'bg-[var(--surface-2)] text-[var(--text-muted)] border-[var(--border)]'
            }`}
          >
            Custom Only
          </button>
          {embedded && (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> New
            </Button>
          )}
        </div>
      </div>

      {/* Muscle group filter chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 min-w-0 max-w-full">
        {(['All', ...MUSCLE_GROUPS] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setMuscleFilter(g)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              muscleFilter === g
                ? 'bg-[var(--accent)] text-[var(--accent-text)] border-transparent'
                : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text)]'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {/* Exercise Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filtered.length === 0 ? (
          <Card className="p-8 text-center md:col-span-2 text-sm text-[var(--text-muted)]">
            No exercises match your search.
          </Card>
        ) : (
          filtered.map((ex) => (
            <Card key={ex.id} className="p-4 flex flex-col justify-between gap-3 hover:border-[var(--border-strong)]">
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => navigate('exercise-detail', { exerciseId: ex.id })}
                  className="flex items-start gap-3 text-left min-w-0 flex-1 cursor-pointer group"
                >
                  <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Dumbbell className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-sm text-[var(--text)] group-hover:text-[var(--accent)] transition-colors">
                        {ex.name}
                      </span>
                      {ex.is_custom && <Badge variant="accent">Custom</Badge>}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      {ex.primary_muscle_group}
                      {ex.secondary_muscle_groups.length > 0 && ` • ${ex.secondary_muscle_groups.join(', ')}`}
                    </div>
                    <div className="text-[11px] text-[var(--text-dim)] mt-0.5">{ex.equipment_type}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('exercise-detail', { exerciseId: ex.id })}
                  aria-label="Open exercise history"
                  className="text-[var(--text-dim)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <ChevronRight className="h-4.5 w-4.5" />
                </button>
              </div>

              {ex.description && (
                <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed">{ex.description}</p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setAddToSplitTarget(ex);
                      setSelectedDayId(workoutDaysAvailable[0]?.id ?? '');
                      setSelectedSets('3');
                    }}
                    disabled={workoutDaysAvailable.length === 0}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add to Split
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSettingsModal({ open: true, exerciseId: ex.id, name: ex.name })}
                  >
                    <Sliders className="h-3.5 w-3.5" /> Rules
                  </Button>
                </div>

                {ex.is_custom && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(ex)}
                      aria-label={`Edit ${ex.name}`}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(ex)}
                      aria-label={`Delete ${ex.name}`}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[#f87171] hover:bg-[rgba(239,68,68,0.1)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </Card>
          ))
        )}
      </div>

      {/* Create / Edit Custom Exercise Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit Custom Exercise' : 'New Custom Exercise'}
        description="Add custom movements with full independent progression tracking"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formErr && (
            <div className="rounded-xl bg-[rgba(239,68,68,0.12)] border border-[rgba(239,68,68,0.28)] px-3 py-2 text-xs text-[#f87171]">
              {formErr}
            </div>
          )}
          <div>
            <Label>Exercise Name</Label>
            <Input value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="e.g., Pendulum Squat" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Primary Muscle Group</Label>
              <Select value={formPrimary} onChange={(e) => setFormPrimary(e.target.value as MuscleGroup)}>
                {MUSCLE_GROUPS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Equipment Type</Label>
              <Select value={formEquipment} onChange={(e) => setFormEquipment(e.target.value as EquipmentType)}>
                {EQUIPMENT_TYPES.map((eq) => (
                  <option key={eq} value={eq}>{eq}</option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label>Secondary Muscles (Optional)</Label>
            <div className="flex flex-wrap gap-1.5">
              {MUSCLE_GROUPS.filter((m) => m !== formPrimary).map((m) => {
                const active = formSecondary.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      setFormSecondary((prev) =>
                        prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
                      )
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[rgba(200,241,53,0.3)]'
                        : 'bg-[var(--surface-2)] text-[var(--text-muted)] border-[var(--border)]'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <Label>Description</Label>
            <Textarea value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="What this exercise targets..." />
          </div>
          <div>
            <Label>Instructions (Optional)</Label>
            <Textarea value={formInstr} onChange={(e) => setFormInstr(e.target.value)} placeholder="Setup, execution cues, tempo..." />
          </div>
          <div>
            <Label>Demonstration Image URL (Optional)</Label>
            <Input value={formImg} onChange={(e) => setFormImg(e.target.value)} placeholder="https://..." />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditorOpen(false)}>Cancel</Button>
            <Button type="submit">{editing ? 'Save Changes' : 'Create Exercise'}</Button>
          </div>
        </form>
      </Modal>

      {/* Add to Split Block Modal */}
      <Modal
        open={Boolean(addToSplitTarget)}
        onClose={() => setAddToSplitTarget(null)}
        title={`Add ${addToSplitTarget?.name ?? ''}`}
        description="Choose a workout block in any of your training splits"
      >
        <form onSubmit={handleAddToBlock} className="space-y-4">
          <div>
            <Label>Workout Block</Label>
            <Select value={selectedDayId} onChange={(e) => setSelectedDayId(e.target.value)} required>
              {workoutDaysAvailable.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.templateName} — {d.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Prescribed Sets</Label>
            <Input
              type="number"
              min={1}
              max={20}
              value={selectedSets}
              onChange={(e) => setSelectedSets(e.target.value)}
              className="tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddToSplitTarget(null)}>Cancel</Button>
            <Button type="submit">Add Exercise</Button>
          </div>
        </form>
      </Modal>

      <ExerciseSettingsModal
        open={settingsModal.open}
        onClose={() => setSettingsModal((s) => ({ ...s, open: false }))}
        exerciseId={settingsModal.exerciseId}
        exerciseName={settingsModal.name}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={`Delete ${deleteTarget?.name ?? 'exercise'}?`}
        message="This removes the custom exercise from your library and templates. Past completed workouts will retain their recorded snapshots."
        confirmLabel="Delete"
        destructive
      />
    </div>
  );
};
