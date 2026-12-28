import Dexie, { type Table } from 'dexie';
import type {
  CompletedExercise,
  CompletedSet,
  Exercise,
  ExerciseProgressionHistory,
  Gym,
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
import { resolveProgressionGymKey } from '../lib/gym-scope';
import { createId, nowIso } from '../lib/utils';

export class SmartGymDB extends Dexie {
  users!: Table<User, string>;
  user_preferences!: Table<UserPreferences, string>;
  gyms!: Table<Gym, string>;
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

    // Version 2: Multi-gym support (Dumbbell & Barbell shared via '__shared__'; all others scoped per gym)
    // and exercise swap snapshots. Backfills existing data into a default "Main Gym" with zero data loss.
    this.version(2)
      .stores({
        users: 'id, &email, is_guest, created_at',
        user_preferences: 'id, &user_id',
        gyms: 'id, user_id, is_default, created_at',
        workout_templates: 'id, user_id, is_active, created_at',
        workout_days: 'id, user_id, template_id, order_index, [template_id+order_index]',
        exercises: 'id, user_id, primary_muscle_group, equipment_type, is_custom, name',
        workout_exercises: 'id, user_id, template_id, workout_day_id, exercise_id, [workout_day_id+order_index]',
        progression_settings: 'id, user_id, gym_id, exercise_id, &[user_id+gym_id+exercise_id]',
        workout_sessions: 'id, user_id, gym_id, status, template_id, workout_day_id, started_at, completed_at',
        completed_exercises: 'id, user_id, session_id, exercise_id, order_index, [session_id+order_index]',
        completed_sets: 'id, user_id, session_id, completed_exercise_id, exercise_id, [completed_exercise_id+set_number]',
        exercise_progression_history:
          'id, user_id, gym_id, exercise_id, session_id, recorded_at, [user_id+exercise_id], [user_id+gym_id+exercise_id]',
        personal_records:
          'id, user_id, gym_id, exercise_id, session_id, record_type, achieved_at, [user_id+exercise_id], [user_id+gym_id+exercise_id]',
      })
      .upgrade(async (tx) => {
        const ts = nowIso();
        const users = await tx.table('users').toArray();
        const exercises = (await tx.table('exercises').toArray()) as Exercise[];
        const eqByExId = new Map<string, string>(
          SEED_EXERCISES.map((e) => [e.id, e.equipment_type])
        );
        for (const e of exercises) {
          eqByExId.set(e.id, e.equipment_type);
        }

        const defaultGymByUser = new Map<string, Gym>();
        for (const u of users) {
          const gym: Gym = {
            id: createId(),
            user_id: u.id,
            name: 'Main Gym',
            is_default: true,
            notes: '',
            created_at: ts,
            updated_at: ts,
          };
          await tx.table('gyms').put(gym);
          defaultGymByUser.set(u.id, gym);
        }

        await tx
          .table('user_preferences')
          .toCollection()
          .modify((pref: Record<string, unknown>) => {
            const gym = defaultGymByUser.get(String(pref.user_id));
            if (pref.active_gym_id === undefined) {
              pref.active_gym_id = gym?.id ?? null;
            }
          });

        await tx
          .table('workout_sessions')
          .toCollection()
          .modify((sess: Record<string, unknown>) => {
            if (!sess.gym_id) {
              const gym = defaultGymByUser.get(String(sess.user_id));
              sess.gym_id = gym?.id ?? null;
              sess.gym_name_snapshot = gym?.name ?? 'Main Gym';
            }
          });

        await tx
          .table('progression_settings')
          .toCollection()
          .modify((ps: Record<string, unknown>) => {
            if (!ps.gym_id) {
              const gym = defaultGymByUser.get(String(ps.user_id));
              const eq = eqByExId.get(String(ps.exercise_id));
              ps.gym_id = resolveProgressionGymKey(eq, gym?.id ?? null);
            }
          });

        await tx
          .table('exercise_progression_history')
          .toCollection()
          .modify((h: Record<string, unknown>) => {
            if (!h.gym_id) {
              const gym = defaultGymByUser.get(String(h.user_id));
              const eq = eqByExId.get(String(h.exercise_id));
              h.gym_id = resolveProgressionGymKey(eq, gym?.id ?? null);
            }
          });

        await tx
          .table('personal_records')
          .toCollection()
          .modify((pr: Record<string, unknown>) => {
            if (!pr.gym_id) {
              const gym = defaultGymByUser.get(String(pr.user_id));
              const eq = eqByExId.get(String(pr.exercise_id));
              pr.gym_id = resolveProgressionGymKey(eq, gym?.id ?? null);
            }
          });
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
