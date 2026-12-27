import type { WorkoutDayType } from '../types/domain';

export interface BlueprintExercise {
  exerciseId: string;
  targetSets: number;
}

export interface BlueprintDay {
  name: string;
  dayType: WorkoutDayType;
  exercises: BlueprintExercise[];
}

export interface StarterBlueprint {
  id: string;
  name: string;
  summary: string;
  cycleLabel: string;
  days: BlueprintDay[];
}

/**
 * Optional editable starter blueprints that users may explicitly copy into
 * real editable database templates. Never auto-loaded or forced.
 */
export const STARTER_BLUEPRINTS: StarterBlueprint[] = [
  {
    id: 'bp-pplul',
    name: 'PPLUL (5-Block)',
    summary: 'Push, Pull, Legs, Upper, Lower — balanced strength and hypertrophy cycle.',
    cycleLabel: '5 blocks',
    days: [
      {
        name: 'Push',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-barbell-bench-press', targetSets: 3 },
          { exerciseId: 'ex-incline-dumbbell-press', targetSets: 3 },
          { exerciseId: 'ex-overhead-press', targetSets: 3 },
          { exerciseId: 'ex-lateral-raises', targetSets: 3 },
          { exerciseId: 'ex-tricep-rope-pushdown', targetSets: 3 },
        ],
      },
      {
        name: 'Pull',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-barbell-row', targetSets: 3 },
          { exerciseId: 'ex-lat-pulldown', targetSets: 3 },
          { exerciseId: 'ex-seated-cable-row', targetSets: 3 },
          { exerciseId: 'ex-face-pull', targetSets: 3 },
          { exerciseId: 'ex-ez-bar-curl', targetSets: 3 },
        ],
      },
      {
        name: 'Legs',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-barbell-squat', targetSets: 3 },
          { exerciseId: 'ex-romanian-deadlift', targetSets: 3 },
          { exerciseId: 'ex-leg-press', targetSets: 3 },
          { exerciseId: 'ex-lying-leg-curl', targetSets: 3 },
          { exerciseId: 'ex-standing-calf-raise', targetSets: 3 },
        ],
      },
      {
        name: 'Upper',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-dumbbell-bench-press', targetSets: 3 },
          { exerciseId: 'ex-chest-supported-row', targetSets: 3 },
          { exerciseId: 'ex-db-shoulder-press', targetSets: 3 },
          { exerciseId: 'ex-cable-lateral-raise', targetSets: 3 },
          { exerciseId: 'ex-hammer-curl', targetSets: 3 },
          { exerciseId: 'ex-overhead-tricep-ext', targetSets: 3 },
        ],
      },
      {
        name: 'Lower',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-hack-squat', targetSets: 3 },
          { exerciseId: 'ex-barbell-hip-thrust', targetSets: 3 },
          { exerciseId: 'ex-seated-leg-curl', targetSets: 3 },
          { exerciseId: 'ex-leg-extension', targetSets: 3 },
          { exerciseId: 'ex-seated-calf-raise', targetSets: 3 },
          { exerciseId: 'ex-cable-crunch', targetSets: 3 },
        ],
      },
    ],
  },
  {
    id: 'bp-ppl-arms',
    name: 'PPL + Arms (4-Block)',
    summary: 'Compact 4-block rotation with a dedicated Arms + Core day.',
    cycleLabel: '4 blocks',
    days: [
      {
        name: 'Push',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-barbell-bench-press', targetSets: 3 },
          { exerciseId: 'ex-incline-dumbbell-press', targetSets: 3 },
          { exerciseId: 'ex-lateral-raises', targetSets: 3 },
          { exerciseId: 'ex-cable-chest-fly', targetSets: 3 },
        ],
      },
      {
        name: 'Pull',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-pull-up', targetSets: 3 },
          { exerciseId: 'ex-barbell-row', targetSets: 3 },
          { exerciseId: 'ex-seated-cable-row', targetSets: 3 },
          { exerciseId: 'ex-rear-delt-fly', targetSets: 3 },
        ],
      },
      {
        name: 'Legs',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-barbell-squat', targetSets: 3 },
          { exerciseId: 'ex-romanian-deadlift', targetSets: 3 },
          { exerciseId: 'ex-leg-extension', targetSets: 3 },
          { exerciseId: 'ex-lying-leg-curl', targetSets: 3 },
          { exerciseId: 'ex-standing-calf-raise', targetSets: 3 },
        ],
      },
      {
        name: 'Arms + Core',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-barbell-curl', targetSets: 3 },
          { exerciseId: 'ex-tricep-rope-pushdown', targetSets: 3 },
          { exerciseId: 'ex-incline-db-curl', targetSets: 3 },
          { exerciseId: 'ex-overhead-tricep-ext', targetSets: 3 },
          { exerciseId: 'ex-hanging-leg-raise', targetSets: 3 },
          { exerciseId: 'ex-cable-crunch', targetSets: 3 },
        ],
      },
    ],
  },
  {
    id: 'bp-ppl-rest-ularms',
    name: 'PPL + Rest + Upper/Lower/Arms (7-Block)',
    summary: 'Custom cycle with a scheduled recovery block mid-cycle.',
    cycleLabel: '7 blocks',
    days: [
      {
        name: 'Push',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-barbell-bench-press', targetSets: 3 },
          { exerciseId: 'ex-db-shoulder-press', targetSets: 3 },
          { exerciseId: 'ex-lateral-raises', targetSets: 3 },
          { exerciseId: 'ex-tricep-rope-pushdown', targetSets: 3 },
        ],
      },
      {
        name: 'Pull',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-lat-pulldown', targetSets: 3 },
          { exerciseId: 'ex-single-arm-db-row', targetSets: 3 },
          { exerciseId: 'ex-face-pull', targetSets: 3 },
          { exerciseId: 'ex-ez-bar-curl', targetSets: 3 },
        ],
      },
      {
        name: 'Legs',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-barbell-squat', targetSets: 3 },
          { exerciseId: 'ex-romanian-deadlift', targetSets: 3 },
          { exerciseId: 'ex-standing-calf-raise', targetSets: 3 },
        ],
      },
      { name: 'Rest', dayType: 'rest', exercises: [] },
      {
        name: 'Upper',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-incline-barbell-press', targetSets: 3 },
          { exerciseId: 'ex-chest-supported-row', targetSets: 3 },
          { exerciseId: 'ex-cable-lateral-raise', targetSets: 3 },
        ],
      },
      {
        name: 'Lower',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-leg-press', targetSets: 3 },
          { exerciseId: 'ex-seated-leg-curl', targetSets: 3 },
          { exerciseId: 'ex-barbell-hip-thrust', targetSets: 3 },
          { exerciseId: 'ex-seated-calf-raise', targetSets: 3 },
        ],
      },
      {
        name: 'Arms + Core',
        dayType: 'workout',
        exercises: [
          { exerciseId: 'ex-hammer-curl', targetSets: 3 },
          { exerciseId: 'ex-skull-crushers', targetSets: 3 },
          { exerciseId: 'ex-wrist-curl', targetSets: 3 },
          { exerciseId: 'ex-ab-wheel-rollout', targetSets: 3 },
        ],
      },
    ],
  },
];
