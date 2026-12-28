import React, { useEffect, useMemo, useState } from 'react';
import { Search, Plus, Dumbbell, Check } from 'lucide-react';
import { Modal, Input, Button, Badge, Label, Select, Switch } from '../ui/primitives';
import { MUSCLE_GROUPS, EQUIPMENT_TYPES, type EquipmentType, type Exercise, type MuscleGroup } from '../../types/domain';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';
import { createCustomExercise } from '../../db/repository';
import { displayToKg } from '../../lib/utils';

interface ExercisePickerModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  showSetConfig?: boolean;
  initialMuscleFilter?: MuscleGroup | 'All';
  excludeExerciseId?: string | null;
  showPermanentSwapOption?: boolean;
  permanentSwapLabel?: string;
  onSelect: (payload: {
    exercise: Exercise;
    targetSets: number;
    startingWeightKg: number | null;
    makePermanent: boolean;
  }) => void | Promise<void>;
}

export const ExercisePickerModal: React.FC<ExercisePickerModalProps> = ({
  open,
  onClose,
  title = 'Add Exercise',
  description = 'Search the exercise library or create a custom movement',
  showSetConfig = true,
  initialMuscleFilter = 'All',
  excludeExerciseId = null,
  showPermanentSwapOption = false,
  permanentSwapLabel = 'Also update this workout split permanently',
  onSelect,
}) => {
  const exercises = useAppStore((s) => s.exercises);
  const prefs = useAppStore((s) => s.preferences);
  const refresh = useAppStore((s) => s.refresh);
  const toast = useAppStore((s) => s.toast);
  const currentUser = useAuthStore((s) => s.currentUser);
  const unit = prefs?.weight_unit ?? 'kg';

  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | 'All'>(initialMuscleFilter);
  const [targetSets, setTargetSets] = useState('3');
  const [startingWeight, setStartingWeight] = useState('');
  const [makePermanent, setMakePermanent] = useState(false);
  const [creating, setCreating] = useState(false);

  // Quick custom exercise form
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState<MuscleGroup>('Chest');
  const [customEquipment, setCustomEquipment] = useState<EquipmentType>('Dumbbell');

  useEffect(() => {
    if (!open) return;
    setMuscleFilter(initialMuscleFilter);
    setMakePermanent(false);
    setQuery('');
    setCreating(false);
    if (initialMuscleFilter !== 'All') {
      setCustomMuscle(initialMuscleFilter);
    }
  }, [open, initialMuscleFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (excludeExerciseId && ex.id === excludeExerciseId) return false;
      if (muscleFilter !== 'All' && ex.primary_muscle_group !== muscleFilter) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.primary_muscle_group.toLowerCase().includes(q) ||
        ex.equipment_type.toLowerCase().includes(q)
      );
    });
  }, [exercises, query, muscleFilter, excludeExerciseId]);

  const handlePick = async (ex: Exercise) => {
    const parsedSets = Math.max(1, Math.min(20, Number(targetSets) || 3));
    const parsedW = startingWeight.trim() === '' ? null : displayToKg(Number(startingWeight), unit);
    await onSelect({
      exercise: ex,
      targetSets: parsedSets,
      startingWeightKg: parsedW !== null && Number.isFinite(parsedW) && parsedW >= 0 ? parsedW : null,
      makePermanent: showPermanentSwapOption ? makePermanent : false,
    });
    setQuery('');
    setStartingWeight('');
    setMakePermanent(false);
    onClose();
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || customName.trim().length < 2) return;
    try {
      const ex = await createCustomExercise(currentUser.id, {
        name: customName.trim(),
        primary_muscle_group: customMuscle,
        secondary_muscle_groups: [],
        equipment_type: customEquipment,
        description: '',
        instructions: '',
        image_url: null,
      });
      await refresh();
      toast({ title: 'Custom exercise created', description: ex.name, variant: 'success' });
      setCreating(false);
      setCustomName('');
      await handlePick(ex);
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Could not create exercise', variant: 'error' });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {showPermanentSwapOption && !creating && (
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--text)]">{permanentSwapLabel}</div>
              <div className="text-[11px] text-[var(--text-dim)]">
                Off = swap for this session only (default stays unchanged).
              </div>
            </div>
            <Switch
              checked={makePermanent}
              onCheckedChange={setMakePermanent}
              ariaLabel="Update split permanently"
            />
          </div>
        )}
        {creating ? (
          <form onSubmit={handleQuickCreate} className="space-y-3.5">
            <div>
              <Label>Exercise Name</Label>
              <Input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g., Weighted Cable Crunch"
                required
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Muscle Group</Label>
                <Select value={customMuscle} onChange={(e) => setCustomMuscle(e.target.value as MuscleGroup)}>
                  {MUSCLE_GROUPS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Equipment</Label>
                <Select value={customEquipment} onChange={(e) => setCustomEquipment(e.target.value as EquipmentType)}>
                  {EQUIPMENT_TYPES.map((eq) => (
                    <option key={eq} value={eq}>
                      {eq}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setCreating(false)}>
                Back to Search
              </Button>
              <Button type="submit">
                <Check className="h-4 w-4" /> Save & Add
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="relative">
              <Search className="h-4 w-4 text-[var(--text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search bench press, squat, cable..."
                className="pl-10"
              />
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1 min-w-0 max-w-full">
              {(['All', ...MUSCLE_GROUPS] as const).map((group) => (
                <button
                  key={group}
                  type="button"
                  onClick={() => setMuscleFilter(group)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border ${
                    muscleFilter === group
                      ? 'bg-[var(--accent)] text-[var(--accent-text)] border-transparent'
                      : 'bg-[var(--surface-2)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text)]'
                  }`}
                >
                  {group}
                </button>
              ))}
            </div>

            <div className="space-y-1.5 min-h-[140px]">
              {filtered.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm text-[var(--text-muted)]">No matching exercises found.</p>
                  <Button variant="secondary" size="sm" className="mt-3" onClick={() => setCreating(true)}>
                    <Plus className="h-4 w-4" /> Create Custom Exercise
                  </Button>
                </div>
              ) : (
                filtered.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => handlePick(ex)}
                    className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-transparent hover:border-[var(--accent)] transition-all text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-9 w-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                        <Dumbbell className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--text)] truncate">{ex.name}</div>
                        <div className="text-xs text-[var(--text-muted)] flex items-center gap-2">
                          <span>{ex.primary_muscle_group}</span>
                          <span>•</span>
                          <span>{ex.equipment_type}</span>
                          {ex.is_custom && <Badge variant="accent">Custom</Badge>}
                        </div>
                      </div>
                    </div>
                    <Plus className="h-4 w-4 text-[var(--accent)] shrink-0" />
                  </button>
                ))
              )}
            </div>

            {showSetConfig && (
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div>
                  <Label className="mb-1">Default Sets</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={targetSets}
                    onChange={(e) => setTargetSets(e.target.value)}
                    className="h-9 tabular-nums"
                  />
                </div>
                <div>
                  <Label className="mb-1">Starting Weight ({unit})</Label>
                  <Input
                    type="number"
                    step="0.5"
                    min={0}
                    value={startingWeight}
                    onChange={(e) => setStartingWeight(e.target.value)}
                    placeholder="Optional"
                    className="h-9 tabular-nums"
                  />
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[var(--border)] flex justify-between items-center">
              <span className="text-xs text-[var(--text-dim)]">{filtered.length} exercises</span>
              <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
                <Plus className="h-3.5 w-3.5" /> New Custom
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
