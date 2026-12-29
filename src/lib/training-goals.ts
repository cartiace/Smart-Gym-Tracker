import type { ProgressionSettings, SetEffort, TrainingGoal, UserPreferences, WorkoutTemplate } from '../types/domain';

export interface TrainingGoalPreset {
  id: TrainingGoal;
  label: string;
  shortLabel: string;
  description: string;
  minReps: number;
  maxReps: number;
  weightIncrementKg: number;
  restSeconds: number;
  defaultSets: number;
  /** Whether progression pushes load automatically when max reps are hit. */
  progressLoadAutomatically: boolean;
  /** For plyo/power, max effort warns user to prioritize speed & recovery instead of grinding load. */
  explosiveFocus: boolean;
}

export const TRAINING_GOAL_LIST: TrainingGoal[] = [
  'hypertrophy',
  'strength',
  'endurance',
  'plyo',
  'power',
  'maintenance',
  'custom',
];

export const TRAINING_GOAL_PRESETS: Record<TrainingGoal, TrainingGoalPreset> = {
  hypertrophy: {
    id: 'hypertrophy',
    label: 'Hypertrophy (Muscle Growth)',
    shortLabel: 'Hypertrophy',
    description: 'All sets together double progression (8–12 reps, +2.5 kg step).',
    minReps: 8,
    maxReps: 12,
    weightIncrementKg: 2.5,
    restSeconds: 90,
    defaultSets: 3,
    progressLoadAutomatically: true,
    explosiveFocus: false,
  },
  strength: {
    id: 'strength',
    label: 'Strength (Max Force)',
    shortLabel: 'Strength',
    description: 'Heavier low-rep range (3–6 reps, +2.5 kg step, longer rest).',
    minReps: 3,
    maxReps: 6,
    weightIncrementKg: 2.5,
    restSeconds: 180,
    defaultSets: 4,
    progressLoadAutomatically: true,
    explosiveFocus: false,
  },
  endurance: {
    id: 'endurance',
    label: 'Muscular Endurance',
    shortLabel: 'Endurance',
    description: 'High-rep density progression (15–25 reps, +1 kg step, short rest).',
    minReps: 15,
    maxReps: 25,
    weightIncrementKg: 1,
    restSeconds: 45,
    defaultSets: 3,
    progressLoadAutomatically: true,
    explosiveFocus: false,
  },
  plyo: {
    id: 'plyo',
    label: 'Plyometrics (Speed & Bounce)',
    shortLabel: 'Plyo',
    description: 'Quality-first reps (3–6 explosive reps, full rest, holds load unless you add it).',
    minReps: 3,
    maxReps: 6,
    weightIncrementKg: 0.5,
    restSeconds: 150,
    defaultSets: 4,
    progressLoadAutomatically: false,
    explosiveFocus: true,
  },
  power: {
    id: 'power',
    label: 'Power (Explosive Strength)',
    shortLabel: 'Power',
    description: 'Fast intent (3–5 reps, +2.5 kg step, gated by effort so speed stays sharp).',
    minReps: 3,
    maxReps: 5,
    weightIncrementKg: 2.5,
    restSeconds: 180,
    defaultSets: 4,
    progressLoadAutomatically: true,
    explosiveFocus: true,
  },
  maintenance: {
    id: 'maintenance',
    label: 'Maintenance / Deload',
    shortLabel: 'Maintain',
    description: 'Holds current load and reps to retain strength while recovering.',
    minReps: 8,
    maxReps: 12,
    weightIncrementKg: 2.5,
    restSeconds: 90,
    defaultSets: 3,
    progressLoadAutomatically: false,
    explosiveFocus: false,
  },
  custom: {
    id: 'custom',
    label: 'Custom Rules',
    shortLabel: 'Custom',
    description: 'Use your exact min/max reps, weight step, and set count.',
    minReps: 8,
    maxReps: 12,
    weightIncrementKg: 2.5,
    restSeconds: 90,
    defaultSets: 3,
    progressLoadAutomatically: true,
    explosiveFocus: false,
  },
};

export const SET_EFFORT_OPTIONS: Array<{
  id: SetEffort;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  { id: 'easy', label: 'Easy', shortLabel: 'Easy', hint: '3+ reps left in reserve' },
  { id: 'good', label: 'Good', shortLabel: 'Good', hint: '1–2 reps left in reserve' },
  { id: 'hard', label: 'Hard', shortLabel: 'Hard', hint: '0–1 reps left in reserve' },
  { id: 'max', label: 'Max', shortLabel: 'Max', hint: 'True limit / grind' },
];

export function nextSetEffort(current: SetEffort | null | undefined): SetEffort | null {
  if (!current) return 'easy';
  if (current === 'easy') return 'good';
  if (current === 'good') return 'hard';
  if (current === 'hard') return 'max';
  return null;
}

export function resolveEffectiveTrainingGoal(params: {
  progression?: Pick<ProgressionSettings, 'training_goal'> | null;
  template?: Pick<WorkoutTemplate, 'training_goal'> | null;
  preferences?: Pick<UserPreferences, 'default_training_goal'> | null;
}): TrainingGoal {
  return (
    params.progression?.training_goal ??
    params.template?.training_goal ??
    params.preferences?.default_training_goal ??
    'hypertrophy'
  );
}

export function getTrainingGoalPreset(goal: TrainingGoal | null | undefined): TrainingGoalPreset {
  if (!goal || !(goal in TRAINING_GOAL_PRESETS)) {
    return TRAINING_GOAL_PRESETS.hypertrophy;
  }
  return TRAINING_GOAL_PRESETS[goal];
}
