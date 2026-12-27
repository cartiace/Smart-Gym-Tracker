import Dexie, { type Table } from 'dexie';
import type {
  CompletedExercise,
  CompletedSet,
  Exercise,
  ExerciseProgressionHistory,
  PersonalRecord,
  ProgressionSettings,
  User,
  UserPreferences,
  WorkoutDay,
  WorkoutExercise,
  WorkoutSession,
  WorkoutTemplate,
} from '../types/domain';
import { SEED_EXERCISES } from '../data/seed-exercises';

export class SmartGymDB extends Dexie {
  users!: Table<User, string>;
  user_preferences!: Table<UserPreferences, string>;
  workout_templates!: Table<WorkoutTemplate, string>;
  workout_days!: Table<WorkoutDay, string>;
  exercises!: Table<Exercise, string>;
  workout_exercises!: Table<WorkoutExercise, string>;
  progression_settings!: Table<ProgressionSettings, string>;
  workout_sessions!: Table<WorkoutSession, string>;
  completed_exercises!: Table<CompletedExercise, string>;
  completed_sets!: Table<CompletedSet, string>;
  exercise_progression_history!: Table<ExerciseProgressionHistory, string>;
  personal_records!: Table<PersonalRecord, string>;

  constructor() {
    super('smart_gym_db_v1');

    this.version(1).stores({
      users: 'id, &email, is_guest, created_at',
      user_preferences: 'id, &user_id',
      workout_templates: 'id, user_id, is_active, created_at',
      workout_days: 'id, user_id, template_id, order_index, [template_id+order_index]',
      exercises: 'id, user_id, primary_muscle_group, equipment_type, is_custom, name',
      workout_exercises: 'id, user_id, template_id, workout_day_id, exercise_id, [workout_day_id+order_index]',
      progression_settings: 'id, user_id, exercise_id, &[user_id+exercise_id]',
      workout_sessions: 'id, user_id, status, template_id, workout_day_id, started_at, completed_at',
      completed_exercises: 'id, user_id, session_id, exercise_id, order_index, [session_id+order_index]',
      completed_sets: 'id, user_id, session_id, completed_exercise_id, exercise_id, [completed_exercise_id+set_number]',
      exercise_progression_history: 'id, user_id, exercise_id, session_id, recorded_at, [user_id+exercise_id]',
      personal_records: 'id, user_id, exercise_id, session_id, record_type, achieved_at, [user_id+exercise_id]',
    });
  }
}

export const db = new SmartGymDB();

let seedPromise: Promise<void> | null = null;

export async function ensureSeedExercises(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      const existingBuiltIns = await db.exercises
        .filter((e) => !e.is_custom)
        .primaryKeys();
      const existingSet = new Set(existingBuiltIns);
      const missing = SEED_EXERCISES.filter((e) => !existingSet.has(e.id));
      if (missing.length > 0) {
        await db.exercises.bulkPut(missing);
      }
    })().finally(() => {
      seedPromise = null;
    });
  }
  await seedPromise;
}
