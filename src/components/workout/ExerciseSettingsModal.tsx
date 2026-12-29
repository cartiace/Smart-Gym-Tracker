import React, { useEffect, useState } from 'react';
import { Sliders, Target } from 'lucide-react';
import { Modal, Button, Input, Label, Select, Switch, Badge } from '../ui/primitives';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';
import { overrideExerciseRecommendation, updateProgressionSettings } from '../../db/repository';
import { displayToKg, kgToDisplay } from '../../lib/utils';
import { manualOverrideSchema, progressionSettingsSchema } from '../../lib/validation';
import { isExerciseSharedAcrossGyms, resolveProgressionGymKey } from '../../lib/gym-scope';
import { TRAINING_GOAL_LIST, TRAINING_GOAL_PRESETS } from '../../lib/training-goals';
import type { TrainingGoal } from '../../types/domain';

interface ExerciseSettingsModalProps {
  open: boolean;
  onClose: () => void;
  exerciseId: string | null;
  exerciseName: string;
  gymId?: string | null;
  initialTab?: 'settings' | 'override';
}

export const ExerciseSettingsModal: React.FC<ExerciseSettingsModalProps> = ({
  open,
  onClose,
  exerciseId,
  exerciseName,
  gymId = null,
  initialTab = 'settings',
}) => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const prefs = useAppStore((s) => s.preferences);
  const gyms = useAppStore((s) => s.gyms);
  const exercises = useAppStore((s) => s.exercises);
  const progressionSettings = useAppStore((s) => s.progressionSettings);
  const refresh = useAppStore((s) => s.refresh);
  const toast = useAppStore((s) => s.toast);
  const unit = prefs?.weight_unit ?? 'kg';

  const exerciseObj = exercises.find((e) => e.id === exerciseId) ?? null;
  const targetGymId = gymId ?? prefs?.active_gym_id ?? gyms[0]?.id ?? null;
  const gymKey = resolveProgressionGymKey(exerciseObj?.equipment_type, targetGymId);
  const shared = isExerciseSharedAcrossGyms(exerciseObj?.equipment_type);
  const scopeLabel = shared ? 'Shared across all gyms' : gyms.find((g) => g.id === targetGymId)?.name ?? 'Active Gym';

  const existing =
    progressionSettings.find((p) => p.exercise_id === exerciseId && p.gym_id === gymKey) ?? null;

  const [tab, setTab] = useState<'settings' | 'override'>(initialTab);
  const [enabled, setEnabled] = useState(true);
  const [goalChoice, setGoalChoice] = useState<string>('inherit');
  const [minReps, setMinReps] = useState('8');
  const [maxReps, setMaxReps] = useState('12');
  const [incrementDisplay, setIncrementDisplay] = useState('2.5');
  const [defaultSets, setDefaultSets] = useState('3');
  const [startingWeightDisplay, setStartingWeightDisplay] = useState('');

  const [overrideWeightDisplay, setOverrideWeightDisplay] = useState('');
  const [overrideReps, setOverrideReps] = useState('8');
  const [overrideReason, setOverrideReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !exerciseId) return;
    setTab(initialTab);
    setError(null);
    const minR = existing?.min_reps ?? prefs?.default_min_reps ?? 8;
    const maxR = existing?.max_reps ?? prefs?.default_max_reps ?? 12;
    const incKg = existing?.weight_increment_kg ?? prefs?.default_weight_increment_kg ?? 2.5;
    setEnabled(existing?.enabled ?? true);
    setGoalChoice(existing?.training_goal ?? 'inherit');
    setMinReps(String(minR));
    setMaxReps(String(maxR));
    setIncrementDisplay(String(kgToDisplay(incKg, unit)));
    setDefaultSets(String(existing?.default_sets ?? 3));
    setStartingWeightDisplay(
      existing?.starting_weight_kg !== null && existing?.starting_weight_kg !== undefined
        ? String(kgToDisplay(existing.starting_weight_kg, unit))
        : ''
    );
    setOverrideWeightDisplay(
      existing?.current_target_weight_kg !== null && existing?.current_target_weight_kg !== undefined
        ? String(kgToDisplay(existing.current_target_weight_kg, unit))
        : ''
    );
    setOverrideReps(String(existing?.current_target_reps ?? minR));
    setOverrideReason('');
  }, [open, exerciseId, initialTab, existing, prefs, unit]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !exerciseId) return;
    setError(null);
    const incKg = displayToKg(Number(incrementDisplay), unit);
    const startKg = startingWeightDisplay.trim() === '' ? null : displayToKg(Number(startingWeightDisplay), unit);
    const parsed = progressionSettingsSchema.safeParse({
      enabled,
      training_goal: goalChoice === 'inherit' ? null : (goalChoice as TrainingGoal),
      min_reps: minReps,
      max_reps: maxReps,
      weight_increment_kg: incKg,
      default_sets: defaultSets,
      starting_weight_kg: startKg,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check your inputs.');
      return;
    }
    await updateProgressionSettings(
      currentUser.id,
      exerciseId,
      {
        enabled: parsed.data.enabled,
        training_goal: parsed.data.training_goal ?? null,
        min_reps: parsed.data.min_reps,
        max_reps: parsed.data.max_reps,
        weight_increment_kg: parsed.data.weight_increment_kg,
        default_sets: parsed.data.default_sets,
        starting_weight_kg: parsed.data.starting_weight_kg ?? null,
      },
      targetGymId
    );
    await refresh();
    toast({ title: 'Progression settings saved', description: exerciseName, variant: 'success' });
    onClose();
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !exerciseId) return;
    setError(null);
    const wKg = displayToKg(Number(overrideWeightDisplay), unit);
    const parsed = manualOverrideSchema.safeParse({
      weight_kg: wKg,
      reps: overrideReps,
      reason: overrideReason || 'Manual target override',
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check override values.');
      return;
    }
    await overrideExerciseRecommendation(
      currentUser.id,
      exerciseId,
      {
        weight_kg: parsed.data.weight_kg,
        reps: parsed.data.reps,
        reason: parsed.data.reason,
      },
      targetGymId
    );
    await refresh();
    toast({
      title: 'Target manually overridden',
      description: `${exerciseName} next target updated`,
      variant: 'success',
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={exerciseName}
      description={`Progression rules • ${scopeLabel}`}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
          <button
            type="button"
            onClick={() => { setTab('settings'); setError(null); }}
            className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'settings' ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" /> Progression Rules
          </button>
          <button
            type="button"
            onClick={() => { setTab('override'); setError(null); }}
            className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'override' ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Target className="h-3.5 w-3.5" /> Manual Override
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-[rgba(239,68,68,0.12)] border border-[rgba(239,68,68,0.28)] px-3 py-2 text-xs text-[#f87171]">
            {error}
          </div>
        )}

        {tab === 'settings' ? (
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div>
                <div className="text-sm font-semibold text-[var(--text)]">Auto-Progression Enabled</div>
                <div className="text-xs text-[var(--text-muted)]">All sets together double progression</div>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} ariaLabel="Toggle auto-progression" />
            </div>

            <div>
              <Label>Training Goal Override</Label>
              <Select
                value={goalChoice}
                onChange={(e) => {
                  const val = e.target.value;
                  setGoalChoice(val);
                  if (val !== 'inherit' && val !== 'custom') {
                    const preset = TRAINING_GOAL_PRESETS[val as TrainingGoal];
                    setMinReps(String(preset.minReps));
                    setMaxReps(String(preset.maxReps));
                    setIncrementDisplay(String(kgToDisplay(preset.weightIncrementKg, unit)));
                    setDefaultSets(String(preset.defaultSets));
                  }
                }}
              >
                <option value="inherit">Use Split / Global Default</option>
                {TRAINING_GOAL_LIST.map((g) => (
                  <option key={g} value={g}>
                    {TRAINING_GOAL_PRESETS[g].label}
                  </option>
                ))}
              </Select>
              {goalChoice !== 'inherit' && (
                <p className="text-[11px] text-[var(--text-dim)] mt-1">
                  {TRAINING_GOAL_PRESETS[goalChoice as TrainingGoal].description}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Min Reps (Reset)</Label>
                <Input type="number" min={1} max={100} value={minReps} onChange={(e) => setMinReps(e.target.value)} className="tabular-nums" />
              </div>
              <div>
                <Label>Max Reps (Trigger)</Label>
                <Input type="number" min={1} max={100} value={maxReps} onChange={(e) => setMaxReps(e.target.value)} className="tabular-nums" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Weight Increment ({unit})</Label>
                <Input type="number" step="0.1" min={0.1} value={incrementDisplay} onChange={(e) => setIncrementDisplay(e.target.value)} className="tabular-nums" />
              </div>
              <div>
                <Label>Default Sets</Label>
                <Input type="number" min={1} max={20} value={defaultSets} onChange={(e) => setDefaultSets(e.target.value)} className="tabular-nums" />
              </div>
            </div>

            <div>
              <Label>Starting Weight ({unit})</Label>
              <Input
                type="number"
                step="0.5"
                min={0}
                value={startingWeightDisplay}
                onChange={(e) => setStartingWeightDisplay(e.target.value)}
                placeholder="Used if no workout history exists yet"
                className="tabular-nums"
              />
            </div>

            <div className="text-xs text-[var(--text-dim)] leading-relaxed bg-[var(--surface-2)] rounded-xl p-3 border border-[var(--border)]">
              Rule: All prescribed sets must hit the rep target before advancing +1 rep. Weight only increases by{' '}
              <strong className="text-[var(--text)]">{incrementDisplay} {unit}</strong> once every prescribed set achieves{' '}
              <strong className="text-[var(--text)]">{maxReps} reps</strong>, then resets to{' '}
              <strong className="text-[var(--text)]">{minReps} reps</strong>.
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">Save Rules</Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSaveOverride} className="space-y-4">
            {existing?.manual_override && (
              <Badge variant="warning">Active manual override: {existing.manual_override_reason || 'Custom target'}</Badge>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Next Weight ({unit})</Label>
                <Input
                  type="number"
                  step="0.5"
                  min={0}
                  value={overrideWeightDisplay}
                  onChange={(e) => setOverrideWeightDisplay(e.target.value)}
                  required
                  className="tabular-nums"
                />
              </div>
              <div>
                <Label>Target Reps / Set</Label>
                <Input
                  type="number"
                  min={1}
                  max={200}
                  value={overrideReps}
                  onChange={(e) => setOverrideReps(e.target.value)}
                  required
                  className="tabular-nums"
                />
              </div>
            </div>
            <div>
              <Label>Reason (Optional)</Label>
              <Input
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g., Deload week, feeling strong, switching machine"
              />
            </div>
            <p className="text-xs text-[var(--text-dim)]">
              Your manual override is logged in progression history without modifying any past completed workouts. Normal auto-progression resumes after the next completed session.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">Apply Override</Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
