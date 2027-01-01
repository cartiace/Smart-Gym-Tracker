import { db, ensureSeedExercises } from './database';
import type {
  ActualSetRecord,
  BackupPayload,
  CompletedExercise,
  CompletedSet,
  Exercise,
  ExerciseProgressionHistory,
  Gym,
  HydratedWorkoutSession,
  PersonalRecord,
  PreviousPerformanceSnapshot,
  ProgressionSettings,
  User,
  UserPreferences,
  WorkoutCompletionResult,
  WorkoutDay,
  WorkoutDayType,
  WorkoutExercise,
  WorkoutSession,
  WorkoutTemplate,
} from '../types/domain';
import { STARTER_BLUEPRINTS } from '../data/starter-blueprints';
import { createId, KG_TO_LBS, nowIso, roundWeight } from '../lib/utils';
import { generateSalt, hashPassword, verifyPassword } from '../lib/crypto';
import { resolveEffectiveTrainingGoal } from '../lib/training-goals';
import { DEFAULT_PROGRESSION_CONFIG, evaluateExerciseProgression } from '../lib/progression-engine';
import { computeNextCycleCursor } from '../lib/cycle-engine';
import { detectNewPersonalRecords } from '../lib/analytics-engine';
import { getSupabaseClient } from '../lib/supabase';
import { backupPayloadSchema } from '../lib/validation';
import { isExerciseSharedAcrossGyms, resolveProgressionGymKey, SHARED_GYM_ID } from '../lib/gym-scope';

export interface UserSnapshotBundle {
  preferences: UserPreferences;
  gyms: Gym[];
  templates: WorkoutTemplate[];
  days: WorkoutDay[];
  workoutExercises: WorkoutExercise[];
  exercises: Exercise[];
  progressionSettings: ProgressionSettings[];
  sessions: WorkoutSession[];
  completedExercises: CompletedExercise[];
  completedSets: CompletedSet[];
  progressionHistory: ExerciseProgressionHistory[];
  personalRecords: PersonalRecord[];
  activeSession: HydratedWorkoutSession | null;
}

const DEFAULT_PREFS_VALUES = {
  weight_unit: 'kg' as const,
  default_min_reps: 8,
  default_max_reps: 12,
  default_weight_increment_kg: 2.5,
  default_rest_seconds: 90,
  auto_start_rest_timer: false,
  sound_enabled: true,
  vibration_enabled: true,
  theme: 'dark' as const,
  active_template_id: null,
  active_gym_id: null,
  last_completed_day_id: null,
  default_training_goal: 'hypertrophy' as const,
  offline_suggestions_enabled: true,
  ai_coach_enabled: false,
  ai_provider: 'gemini' as const,
  ai_model: 'gemini-2.5-flash',
  ai_proxy_url: '',
  default_rest_weekdays: [] as number[],
  ranks_enabled: true,
  bodyweight_sex: 'male' as const,
  bodyweight_kg: null as number | null,
  bodyweight_log: [] as Array<{ id: string; weight_kg: number; recorded_at: string; notes?: string }>,
  auto_check_updates: true,
  skipped_update_version: null as string | null,
};

// ---------------- AUTH & PROFILES ----------------

export async function listLocalUsers(): Promise<User[]> {
  await ensureSeedExercises();
  return db.users.orderBy('created_at').toArray();
}

export async function ensureUserPreferences(userId: string): Promise<UserPreferences> {
  const existing = await db.user_preferences.where('user_id').equals(userId).first();
  if (existing) return existing;

  const prefs: UserPreferences = {
    id: createId(),
    user_id: userId,
    ...DEFAULT_PREFS_VALUES,
    updated_at: nowIso(),
  };
  await db.user_preferences.put(prefs);
  return prefs;
}

export async function ensureDefaultGym(userId: string): Promise<Gym> {
  const existing = await db.gyms.where('user_id').equals(userId).toArray();
  if (existing.length > 0) {
    return existing.find((g) => g.is_default) ?? existing[0];
  }

  const ts = nowIso();
  const gym: Gym = {
    id: createId(),
    user_id: userId,
    name: 'Main Gym',
    is_default: true,
    notes: '',
    created_at: ts,
    updated_at: ts,
  };
  await db.gyms.put(gym);
  const prefs = await ensureUserPreferences(userId);
  if (!prefs.active_gym_id) {
    await db.user_preferences.put({ ...prefs, active_gym_id: gym.id, updated_at: ts });
  }
  return gym;
}

export async function createGym(
  userId: string,
  params: { name: string; notes?: string; setActive?: boolean }
): Promise<Gym> {
  const existing = await db.gyms.where('user_id').equals(userId).toArray();
  const ts = nowIso();
  const gym: Gym = {
    id: createId(),
    user_id: userId,
    name: params.name.trim(),
    is_default: existing.length === 0,
    notes: (params.notes ?? '').trim(),
    created_at: ts,
    updated_at: ts,
  };
  await db.transaction('rw', db.gyms, db.user_preferences, async () => {
    await db.gyms.put(gym);
    if (params.setActive || existing.length === 0) {
      const prefs = await ensureUserPreferences(userId);
      await db.user_preferences.put({ ...prefs, active_gym_id: gym.id, updated_at: ts });
    }
  });
  return gym;
}

export async function updateGym(
  userId: string,
  gymId: string,
  patch: Partial<Pick<Gym, 'name' | 'notes' | 'is_default'>>
): Promise<void> {
  const existing = await db.gyms.get(gymId);
  if (!existing || existing.user_id !== userId) throw new Error('Gym not found');
  const ts = nowIso();
  await db.transaction('rw', db.gyms, async () => {
    if (patch.is_default) {
      const all = await db.gyms.where('user_id').equals(userId).toArray();
      for (const g of all) {
        if (g.id !== gymId && g.is_default) {
          await db.gyms.update(g.id, { is_default: false, updated_at: ts });
        }
      }
    }
    await db.gyms.update(gymId, { ...patch, updated_at: ts });
  });
}

export async function setActiveGym(userId: string, gymId: string): Promise<void> {
  const gym = await db.gyms.get(gymId);
  if (!gym || gym.user_id !== userId) throw new Error('Gym not found');
  const prefs = await ensureUserPreferences(userId);
  await db.user_preferences.put({ ...prefs, active_gym_id: gymId, updated_at: nowIso() });
}

export async function deleteGym(userId: string, gymId: string): Promise<void> {
  const target = await db.gyms.get(gymId);
  if (!target || target.user_id !== userId) return;
  const all = await db.gyms.where('user_id').equals(userId).toArray();
  if (all.length <= 1) {
    throw new Error('You must keep at least one gym profile.');
  }
  const ts = nowIso();
  await db.transaction('rw', db.gyms, db.user_preferences, async () => {
    await db.gyms.delete(gymId);
    const remaining = all.filter((g) => g.id !== gymId);
    const fallback = remaining.find((g) => g.is_default) ?? remaining[0];
    if (target.is_default && fallback) {
      await db.gyms.update(fallback.id, { is_default: true, updated_at: ts });
    }
    const prefs = await ensureUserPreferences(userId);
    if (prefs.active_gym_id === gymId && fallback) {
      await db.user_preferences.put({ ...prefs, active_gym_id: fallback.id, updated_at: ts });
    }
    // Historical workout sessions keep gym_name_snapshot permanently.
  });
}

export async function getOrCreateGuestUser(): Promise<User> {
  await ensureSeedExercises();
  const existingGuest = await db.users.where('email').equals('local@smartgym.app').first();
  if (existingGuest) {
    await ensureUserPreferences(existingGuest.id);
    return existingGuest;
  }

  const ts = nowIso();
  const guest: User = {
    id: createId(),
    email: 'local@smartgym.app',
    display_name: 'My Device Profile',
    password_hash: null,
    salt: null,
    is_guest: true,
    auth_provider: 'local',
    created_at: ts,
    updated_at: ts,
  };
  await db.users.put(guest);
  await ensureUserPreferences(guest.id);
  return guest;
}

export async function createLocalAccount(params: {
  displayName: string;
  email: string;
  password: string;
}): Promise<User> {
  await ensureSeedExercises();
  const email = params.email.trim().toLowerCase();
  const existing = await db.users.where('email').equals(email).first();
  if (existing) {
    throw new Error('An account with this email already exists on this device.');
  }

  const salt = generateSalt();
  const password_hash = await hashPassword(params.password, salt);
  const ts = nowIso();
  const user: User = {
    id: createId(),
    email,
    display_name: params.displayName.trim(),
    password_hash,
    salt,
    is_guest: false,
    auth_provider: 'local',
    created_at: ts,
    updated_at: ts,
  };
  await db.users.put(user);
  await ensureUserPreferences(user.id);
  return user;
}

export async function signInLocalAccount(emailInput: string, password: string): Promise<User> {
  await ensureSeedExercises();
  const email = emailInput.trim().toLowerCase();
  const user = await db.users.where('email').equals(email).first();
  if (!user || !user.password_hash || !user.salt) {
    throw new Error('Invalid email or password.');
  }
  const ok = await verifyPassword(password, user.salt, user.password_hash);
  if (!ok) {
    throw new Error('Invalid email or password.');
  }
  await ensureUserPreferences(user.id);
  return user;
}

export async function ensureMirroredSupabaseUser(params: {
  id: string;
  email: string;
  displayName: string;
}): Promise<User> {
  await ensureSeedExercises();
  const existing = await db.users.get(params.id);
  const ts = nowIso();
  if (existing) {
    await ensureUserPreferences(existing.id);
    return existing;
  }
  const user: User = {
    id: params.id,
    email: params.email.toLowerCase(),
    display_name: params.displayName,
    password_hash: null,
    salt: null,
    is_guest: false,
    auth_provider: 'supabase',
    created_at: ts,
    updated_at: ts,
  };
  await db.users.put(user);
  await ensureUserPreferences(user.id);
  return user;
}

export async function updateUserDisplayName(userId: string, displayName: string): Promise<void> {
  await db.users.update(userId, { display_name: displayName.trim(), updated_at: nowIso() });
}

// ---------------- FULL HYDRATION ----------------

export async function loadUserBundle(userId: string): Promise<UserSnapshotBundle> {
  await ensureSeedExercises();
  const defaultGym = await ensureDefaultGym(userId);
  const [
    preferencesRaw,
    gyms,
    templates,
    days,
    workoutExercises,
    allExercises,
    progressionSettings,
    sessions,
    completedExercises,
    completedSets,
    progressionHistory,
    personalRecords,
  ] = await Promise.all([
    ensureUserPreferences(userId),
    db.gyms.where('user_id').equals(userId).toArray(),
    db.workout_templates.where('user_id').equals(userId).toArray(),
    db.workout_days.where('user_id').equals(userId).toArray(),
    db.workout_exercises.where('user_id').equals(userId).toArray(),
    db.exercises.filter((e) => !e.is_custom || e.user_id === userId).toArray(),
    db.progression_settings.where('user_id').equals(userId).toArray(),
    db.workout_sessions.where('user_id').equals(userId).toArray(),
    db.completed_exercises.where('user_id').equals(userId).toArray(),
    db.completed_sets.where('user_id').equals(userId).toArray(),
    db.exercise_progression_history.where('user_id').equals(userId).toArray(),
    db.personal_records.where('user_id').equals(userId).toArray(),
  ]);

  let preferences = preferencesRaw;
  if (!preferences.active_gym_id || !gyms.some((g) => g.id === preferences.active_gym_id)) {
    preferences = { ...preferences, active_gym_id: defaultGym.id, updated_at: nowIso() };
    await db.user_preferences.put(preferences);
  }

  gyms.sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.created_at.localeCompare(b.created_at));
  templates.sort((a, b) => a.created_at.localeCompare(b.created_at));
  days.sort((a, b) => a.order_index - b.order_index);
  workoutExercises.sort((a, b) => a.order_index - b.order_index);
  allExercises.sort((a, b) => a.name.localeCompare(b.name));
  sessions.sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());
  progressionHistory.sort((a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime());
  personalRecords.sort((a, b) => new Date(b.achieved_at).getTime() - new Date(a.achieved_at).getTime());

  const activeSessionRaw = sessions.find((s) => s.status === 'active' || s.status === 'paused') ?? null;
  let activeSession: HydratedWorkoutSession | null = null;
  if (activeSessionRaw) {
    activeSession = hydrateSession(activeSessionRaw, completedExercises, completedSets);
  }

  return {
    preferences,
    gyms,
    templates,
    days,
    workoutExercises,
    exercises: allExercises,
    progressionSettings,
    sessions,
    completedExercises,
    completedSets,
    progressionHistory,
    personalRecords,
    activeSession,
  };
}

export function hydrateSession(
  session: WorkoutSession,
  allCompletedExercises: CompletedExercise[],
  allCompletedSets: CompletedSet[]
): HydratedWorkoutSession {
  const exercises = allCompletedExercises
    .filter((ce) => ce.session_id === session.id)
    .sort((a, b) => a.order_index - b.order_index)
    .map((ce) => ({
      ...ce,
      sets: allCompletedSets
        .filter((s) => s.completed_exercise_id === ce.id)
        .sort((a, b) => a.set_number - b.set_number),
    }));

  return {
    ...session,
    exercises,
  };
}

// ---------------- PREFERENCES ----------------

export async function updateUserPreferences(
  userId: string,
  patch: Partial<Omit<UserPreferences, 'id' | 'user_id' | 'updated_at'>>
): Promise<UserPreferences> {
  const current = await ensureUserPreferences(userId);
  const updated: UserPreferences = {
    ...current,
    ...patch,
    updated_at: nowIso(),
  };
  await db.user_preferences.put(updated);
  return updated;
}

// ---------------- TEMPLATES & BLOCKS ----------------

export async function createWorkoutTemplate(
  userId: string,
  params: { name: string; description?: string; training_goal?: WorkoutTemplate['training_goal']; setActive?: boolean }
): Promise<WorkoutTemplate> {
  const ts = nowIso();
  const existing = await db.workout_templates.where('user_id').equals(userId).toArray();
  const shouldActivate = params.setActive ?? existing.length === 0;

  const template: WorkoutTemplate = {
    id: createId(),
    user_id: userId,
    name: params.name.trim(),
    description: (params.description ?? '').trim(),
    training_goal: params.training_goal ?? null,
    is_active: shouldActivate,
    cycle_cursor_day_id: null,
    cycle_position: 0,
    archived_at: null,
    created_at: ts,
    updated_at: ts,
  };

  await db.transaction('rw', db.workout_templates, db.user_preferences, async () => {
    if (shouldActivate) {
      for (const t of existing) {
        if (t.is_active) await db.workout_templates.update(t.id, { is_active: false, updated_at: ts });
      }
      const prefs = await ensureUserPreferences(userId);
      await db.user_preferences.put({ ...prefs, active_template_id: template.id, updated_at: ts });
    }
    await db.workout_templates.put(template);
  });

  return template;
}

export async function createTemplateFromBlueprint(
  userId: string,
  blueprintId: string
): Promise<WorkoutTemplate> {
  const blueprint = STARTER_BLUEPRINTS.find((b) => b.id === blueprintId);
  if (!blueprint) throw new Error('Blueprint not found');
  await ensureSeedExercises();

  const ts = nowIso();
  const existing = await db.workout_templates.where('user_id').equals(userId).toArray();
  const templateId = createId();

  const days: WorkoutDay[] = [];
  const wes: WorkoutExercise[] = [];

  blueprint.days.forEach((bd, dIdx) => {
    const dayId = createId();
    days.push({
      id: dayId,
      user_id: userId,
      template_id: templateId,
      name: bd.name,
      day_type: bd.dayType,
      order_index: dIdx,
      color_accent: null,
      notes: '',
      created_at: ts,
      updated_at: ts,
    });
    bd.exercises.forEach((be, eIdx) => {
      wes.push({
        id: createId(),
        user_id: userId,
        template_id: templateId,
        workout_day_id: dayId,
        exercise_id: be.exerciseId,
        order_index: eIdx,
        target_sets: be.targetSets,
        rest_seconds: null,
        notes: '',
        created_at: ts,
        updated_at: ts,
      });
    });
  });

  const template: WorkoutTemplate = {
    id: templateId,
    user_id: userId,
    name: blueprint.name,
    description: blueprint.summary,
    is_active: true,
    cycle_cursor_day_id: days[0]?.id ?? null,
    cycle_position: 0,
    archived_at: null,
    created_at: ts,
    updated_at: ts,
  };

  await db.transaction(
    'rw',
    db.workout_templates,
    db.workout_days,
    db.workout_exercises,
    db.user_preferences,
    async () => {
      for (const t of existing) {
        if (t.is_active) await db.workout_templates.update(t.id, { is_active: false, updated_at: ts });
      }
      await db.workout_templates.put(template);
      if (days.length > 0) await db.workout_days.bulkPut(days);
      if (wes.length > 0) await db.workout_exercises.bulkPut(wes);
      const prefs = await ensureUserPreferences(userId);
      await db.user_preferences.put({ ...prefs, active_template_id: template.id, updated_at: ts });
    }
  );

  return template;
}

export async function updateWorkoutTemplate(
  userId: string,
  templateId: string,
  patch: Partial<Pick<WorkoutTemplate, 'name' | 'description' | 'training_goal' | 'cycle_cursor_day_id' | 'cycle_position'>>
): Promise<void> {
  const existing = await db.workout_templates.get(templateId);
  if (!existing || existing.user_id !== userId) throw new Error('Template not found');
  await db.workout_templates.update(templateId, { ...patch, updated_at: nowIso() });
}

export async function setActiveWorkoutTemplate(userId: string, templateId: string): Promise<void> {
  const ts = nowIso();
  const target = await db.workout_templates.get(templateId);
  if (!target || target.user_id !== userId) throw new Error('Template not found');

  await db.transaction('rw', db.workout_templates, db.user_preferences, async () => {
    const all = await db.workout_templates.where('user_id').equals(userId).toArray();
    for (const t of all) {
      await db.workout_templates.update(t.id, { is_active: t.id === templateId, updated_at: ts });
    }
    const prefs = await ensureUserPreferences(userId);
    await db.user_preferences.put({ ...prefs, active_template_id: templateId, updated_at: ts });
  });
}

export async function deleteWorkoutTemplate(userId: string, templateId: string): Promise<void> {
  const target = await db.workout_templates.get(templateId);
  if (!target || target.user_id !== userId) return;

  // Note: Historical workout_sessions, progression_settings, progression_history, and personal_records
  // are NEVER deleted when a template is deleted!
  await db.transaction(
    'rw',
    db.workout_templates,
    db.workout_days,
    db.workout_exercises,
    db.user_preferences,
    async () => {
      await db.workout_exercises.where('template_id').equals(templateId).delete();
      await db.workout_days.where('template_id').equals(templateId).delete();
      await db.workout_templates.delete(templateId);

      const remaining = await db.workout_templates.where('user_id').equals(userId).toArray();
      const prefs = await ensureUserPreferences(userId);
      if (prefs.active_template_id === templateId || target.is_active) {
        const nextActive = remaining[0] ?? null;
        if (nextActive) {
          await db.workout_templates.update(nextActive.id, { is_active: true, updated_at: nowIso() });
        }
        await db.user_preferences.put({
          ...prefs,
          active_template_id: nextActive?.id ?? null,
          updated_at: nowIso(),
        });
      }
    }
  );
}

export async function addWorkoutDay(
  userId: string,
  templateId: string,
  params: { name: string; day_type: WorkoutDayType; notes?: string }
): Promise<WorkoutDay> {
  const template = await db.workout_templates.get(templateId);
  if (!template || template.user_id !== userId) throw new Error('Template not found');

  const existingDays = await db.workout_days
    .where('template_id')
    .equals(templateId)
    .toArray();
  const ts = nowIso();
  const day: WorkoutDay = {
    id: createId(),
    user_id: userId,
    template_id: templateId,
    name: params.name.trim(),
    day_type: params.day_type,
    order_index: existingDays.length,
    color_accent: null,
    notes: (params.notes ?? '').trim(),
    created_at: ts,
    updated_at: ts,
  };

  await db.transaction('rw', db.workout_days, db.workout_templates, async () => {
    await db.workout_days.put(day);
    if (!template.cycle_cursor_day_id) {
      await db.workout_templates.update(templateId, {
        cycle_cursor_day_id: day.id,
        cycle_position: 0,
        updated_at: ts,
      });
    }
  });
  return day;
}

export async function updateWorkoutDay(
  userId: string,
  dayId: string,
  patch: Partial<Pick<WorkoutDay, 'name' | 'day_type' | 'notes'>>
): Promise<void> {
  const day = await db.workout_days.get(dayId);
  if (!day || day.user_id !== userId) throw new Error('Workout block not found');
  await db.workout_days.update(dayId, { ...patch, updated_at: nowIso() });
}

export async function duplicateWorkoutDay(userId: string, dayId: string): Promise<WorkoutDay> {
  const source = await db.workout_days.get(dayId);
  if (!source || source.user_id !== userId) throw new Error('Workout block not found');

  const existingDays = await db.workout_days.where('template_id').equals(source.template_id).toArray();
  const sourceExercises = await db.workout_exercises.where('workout_day_id').equals(dayId).toArray();
  sourceExercises.sort((a, b) => a.order_index - b.order_index);

  const ts = nowIso();
  const newDay: WorkoutDay = {
    ...source,
    id: createId(),
    name: `${source.name} (Copy)`,
    order_index: existingDays.length,
    created_at: ts,
    updated_at: ts,
  };

  const clonedExercises: WorkoutExercise[] = sourceExercises.map((we, idx) => ({
    ...we,
    id: createId(),
    workout_day_id: newDay.id,
    order_index: idx,
    created_at: ts,
    updated_at: ts,
  }));

  await db.transaction('rw', db.workout_days, db.workout_exercises, async () => {
    await db.workout_days.put(newDay);
    if (clonedExercises.length > 0) await db.workout_exercises.bulkPut(clonedExercises);
  });

  return newDay;
}

export async function deleteWorkoutDay(userId: string, dayId: string): Promise<void> {
  const day = await db.workout_days.get(dayId);
  if (!day || day.user_id !== userId) return;

  await db.transaction('rw', db.workout_days, db.workout_exercises, db.workout_templates, async () => {
    await db.workout_exercises.where('workout_day_id').equals(dayId).delete();
    await db.workout_days.delete(dayId);

    const remaining = (await db.workout_days.where('template_id').equals(day.template_id).toArray())
      .sort((a, b) => a.order_index - b.order_index);
    const ts = nowIso();
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i].order_index !== i) {
        await db.workout_days.update(remaining[i].id, { order_index: i, updated_at: ts });
      }
    }

    const template = await db.workout_templates.get(day.template_id);
    if (template && template.cycle_cursor_day_id === dayId) {
      const next = remaining[Math.min(day.order_index, Math.max(0, remaining.length - 1))] ?? null;
      await db.workout_templates.update(template.id, {
        cycle_cursor_day_id: next?.id ?? null,
        cycle_position: next ? remaining.indexOf(next) : 0,
        updated_at: ts,
      });
    }
  });
}

export async function reorderWorkoutDays(
  userId: string,
  templateId: string,
  orderedDayIds: string[]
): Promise<void> {
  const ts = nowIso();
  const template = await db.workout_templates.get(templateId);
  if (!template || template.user_id !== userId) return;

  await db.transaction('rw', db.workout_days, db.workout_templates, async () => {
    for (let i = 0; i < orderedDayIds.length; i++) {
      await db.workout_days.update(orderedDayIds[i], { order_index: i, updated_at: ts });
    }
    if (template.cycle_cursor_day_id) {
      const newPos = orderedDayIds.indexOf(template.cycle_cursor_day_id);
      if (newPos !== -1) {
        await db.workout_templates.update(templateId, { cycle_position: newPos, updated_at: ts });
      }
    }
  });
}

export async function setTemplateCycleCursor(
  userId: string,
  templateId: string,
  dayId: string
): Promise<void> {
  const template = await db.workout_templates.get(templateId);
  if (!template || template.user_id !== userId) return;
  const days = (await db.workout_days.where('template_id').equals(templateId).toArray())
    .sort((a, b) => a.order_index - b.order_index);
  const idx = days.findIndex((d) => d.id === dayId);
  if (idx === -1) return;
  await db.workout_templates.update(templateId, {
    cycle_cursor_day_id: dayId,
    cycle_position: idx,
    updated_at: nowIso(),
  });
}

// ---------------- WORKOUT EXERCISES ----------------

export async function addExerciseToWorkoutDay(
  userId: string,
  params: {
    templateId: string;
    workoutDayId: string;
    exerciseId: string;
    targetSets?: number;
    startingWeightKg?: number | null;
    notes?: string;
  }
): Promise<WorkoutExercise> {
  const day = await db.workout_days.get(params.workoutDayId);
  if (!day || day.user_id !== userId) throw new Error('Workout block not found');
  const prefs = await ensureUserPreferences(userId);
  const defaultGym = await ensureDefaultGym(userId);
  const ex = await db.exercises.get(params.exerciseId);
  const gymKey = resolveProgressionGymKey(ex?.equipment_type, prefs.active_gym_id ?? defaultGym.id);
  const existing = await db.workout_exercises.where('workout_day_id').equals(params.workoutDayId).toArray();

  const ts = nowIso();
  const targetSets = Math.max(1, params.targetSets ?? 3);
  const we: WorkoutExercise = {
    id: createId(),
    user_id: userId,
    template_id: params.templateId,
    workout_day_id: params.workoutDayId,
    exercise_id: params.exerciseId,
    order_index: existing.length,
    target_sets: targetSets,
    rest_seconds: null,
    notes: (params.notes ?? '').trim(),
    created_at: ts,
    updated_at: ts,
  };

  await db.transaction('rw', db.workout_exercises, db.progression_settings, async () => {
    await db.workout_exercises.put(we);
    const prog = await db.progression_settings
      .where('[user_id+gym_id+exercise_id]')
      .equals([userId, gymKey, params.exerciseId])
      .first();
    if (!prog) {
      await db.progression_settings.put({
        id: createId(),
        user_id: userId,
        gym_id: gymKey,
        exercise_id: params.exerciseId,
        enabled: DEFAULT_PROGRESSION_CONFIG.enabled,
        method: 'all_sets_together',
        min_reps: prefs.default_min_reps,
        max_reps: prefs.default_max_reps,
        weight_increment_kg: prefs.default_weight_increment_kg,
        default_sets: targetSets,
        starting_weight_kg: params.startingWeightKg ?? null,
        current_target_weight_kg: params.startingWeightKg ?? null,
        current_target_reps: prefs.default_min_reps,
        manual_override: false,
        manual_override_reason: null,
        last_recommendation_reason: null,
        last_calculated_at: null,
        updated_at: ts,
      });
    } else if (
      params.startingWeightKg !== undefined &&
      params.startingWeightKg !== null &&
      prog.current_target_weight_kg === null
    ) {
      await db.progression_settings.update(prog.id, {
        starting_weight_kg: params.startingWeightKg,
        current_target_weight_kg: params.startingWeightKg,
        updated_at: ts,
      });
    }
  });

  return we;
}

export async function updateWorkoutExercise(
  userId: string,
  workoutExerciseId: string,
  patch: Partial<Pick<WorkoutExercise, 'target_sets' | 'rest_seconds' | 'notes'>>
): Promise<void> {
  const we = await db.workout_exercises.get(workoutExerciseId);
  if (!we || we.user_id !== userId) return;
  await db.workout_exercises.update(workoutExerciseId, { ...patch, updated_at: nowIso() });
}

export async function removeWorkoutExercise(userId: string, workoutExerciseId: string): Promise<void> {
  const we = await db.workout_exercises.get(workoutExerciseId);
  if (!we || we.user_id !== userId) return;
  await db.transaction('rw', db.workout_exercises, async () => {
    await db.workout_exercises.delete(workoutExerciseId);
    const remaining = (await db.workout_exercises.where('workout_day_id').equals(we.workout_day_id).toArray())
      .sort((a, b) => a.order_index - b.order_index);
    const ts = nowIso();
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i].order_index !== i) {
        await db.workout_exercises.update(remaining[i].id, { order_index: i, updated_at: ts });
      }
    }
  });
}

export async function reorderWorkoutExercises(
  userId: string,
  workoutDayId: string,
  orderedIds: string[]
): Promise<void> {
  const day = await db.workout_days.get(workoutDayId);
  if (!day || day.user_id !== userId) return;
  const ts = nowIso();
  await db.transaction('rw', db.workout_exercises, async () => {
    for (let i = 0; i < orderedIds.length; i++) {
      await db.workout_exercises.update(orderedIds[i], { order_index: i, updated_at: ts });
    }
  });
}

export async function moveWorkoutExerciseToDay(
  userId: string,
  workoutExerciseId: string,
  targetDayId: string
): Promise<void> {
  const we = await db.workout_exercises.get(workoutExerciseId);
  const targetDay = await db.workout_days.get(targetDayId);
  if (!we || we.user_id !== userId || !targetDay || targetDay.user_id !== userId) return;
  if (we.workout_day_id === targetDayId) return;

  const ts = nowIso();
  await db.transaction('rw', db.workout_exercises, async () => {
    const destItems = await db.workout_exercises.where('workout_day_id').equals(targetDayId).toArray();
    await db.workout_exercises.update(workoutExerciseId, {
      workout_day_id: targetDayId,
      template_id: targetDay.template_id,
      order_index: destItems.length,
      updated_at: ts,
    });
    const sourceItems = (await db.workout_exercises.where('workout_day_id').equals(we.workout_day_id).toArray())
      .sort((a, b) => a.order_index - b.order_index);
    for (let i = 0; i < sourceItems.length; i++) {
      if (sourceItems[i].order_index !== i) {
        await db.workout_exercises.update(sourceItems[i].id, { order_index: i, updated_at: ts });
      }
    }
  });
}

// ---------------- EXERCISE LIBRARY ----------------

export async function createCustomExercise(
  userId: string,
  data: Pick<
    Exercise,
    'name' | 'primary_muscle_group' | 'secondary_muscle_groups' | 'equipment_type' | 'description' | 'instructions' | 'image_url'
  >
): Promise<Exercise> {
  const ts = nowIso();
  const exercise: Exercise = {
    id: createId(),
    user_id: userId,
    name: data.name.trim(),
    primary_muscle_group: data.primary_muscle_group,
    secondary_muscle_groups: data.secondary_muscle_groups,
    equipment_type: data.equipment_type,
    description: data.description.trim(),
    instructions: data.instructions.trim(),
    image_url: data.image_url?.trim() || null,
    is_custom: true,
    created_at: ts,
    updated_at: ts,
  };
  await db.exercises.put(exercise);
  return exercise;
}

export async function updateCustomExercise(
  userId: string,
  exerciseId: string,
  patch: Partial<
    Pick<
      Exercise,
      'name' | 'primary_muscle_group' | 'secondary_muscle_groups' | 'equipment_type' | 'description' | 'instructions' | 'image_url'
    >
  >
): Promise<void> {
  const ex = await db.exercises.get(exerciseId);
  if (!ex || !ex.is_custom || ex.user_id !== userId) {
    throw new Error('Only your own custom exercises can be edited.');
  }
  await db.exercises.update(exerciseId, { ...patch, updated_at: nowIso() });
}

export async function deleteCustomExercise(userId: string, exerciseId: string): Promise<void> {
  const ex = await db.exercises.get(exerciseId);
  if (!ex || !ex.is_custom || ex.user_id !== userId) {
    throw new Error('Only your own custom exercises can be deleted.');
  }
  await db.transaction('rw', db.exercises, db.workout_exercises, async () => {
    await db.workout_exercises.where('exercise_id').equals(exerciseId).and((we) => we.user_id === userId).delete();
    await db.exercises.delete(exerciseId);
  });
}

// ---------------- PROGRESSION SETTINGS & OVERRIDES ----------------

export async function getOrCreateProgressionSettings(
  userId: string,
  exerciseId: string,
  gymIdOverride?: string | null
): Promise<ProgressionSettings> {
  await ensureSeedExercises();
  const [ex, prefs, defaultGym] = await Promise.all([
    db.exercises.get(exerciseId),
    ensureUserPreferences(userId),
    ensureDefaultGym(userId),
  ]);
  const gymKey = resolveProgressionGymKey(ex?.equipment_type, gymIdOverride ?? prefs.active_gym_id ?? defaultGym.id);

  const existing = await db.progression_settings
    .where('[user_id+gym_id+exercise_id]')
    .equals([userId, gymKey, exerciseId])
    .first();
  if (existing) return existing;

  // For a new gym on a machine/cable exercise, borrow rule preferences (rep range/increment/sets)
  // from any existing record for this exercise, but NEVER copy the old gym's working weight!
  const ruleTemplate = await db.progression_settings
    .where('user_id')
    .equals(userId)
    .and((p) => p.exercise_id === exerciseId)
    .first();

  const created: ProgressionSettings = {
    id: createId(),
    user_id: userId,
    gym_id: gymKey,
    exercise_id: exerciseId,
    enabled: ruleTemplate?.enabled ?? true,
    method: 'all_sets_together',
    min_reps: ruleTemplate?.min_reps ?? prefs.default_min_reps,
    max_reps: ruleTemplate?.max_reps ?? prefs.default_max_reps,
    weight_increment_kg: ruleTemplate?.weight_increment_kg ?? prefs.default_weight_increment_kg,
    default_sets: ruleTemplate?.default_sets ?? 3,
    starting_weight_kg: null,
    current_target_weight_kg: null,
    current_target_reps: ruleTemplate?.min_reps ?? prefs.default_min_reps,
    manual_override: false,
    manual_override_reason: null,
    last_recommendation_reason: null,
    last_calculated_at: null,
    updated_at: nowIso(),
  };
  await db.progression_settings.put(created);
  return created;
}

export async function updateProgressionSettings(
  userId: string,
  exerciseId: string,
  patch: Partial<
    Pick<
      ProgressionSettings,
      'enabled' | 'training_goal' | 'min_reps' | 'max_reps' | 'weight_increment_kg' | 'default_sets' | 'starting_weight_kg'
    >
  >,
  gymIdOverride?: string | null
): Promise<ProgressionSettings> {
  const existing = await getOrCreateProgressionSettings(userId, exerciseId, gymIdOverride);
  const nextMin = patch.min_reps ?? existing.min_reps;
  const nextMax = Math.max(nextMin, patch.max_reps ?? existing.max_reps);
  const nextTargetWeight =
    existing.current_target_weight_kg === null && patch.starting_weight_kg !== undefined
      ? patch.starting_weight_kg
      : existing.current_target_weight_kg;
  const clampedTargetReps = Math.min(nextMax, Math.max(nextMin, existing.current_target_reps));

  const updated: ProgressionSettings = {
    ...existing,
    ...patch,
    min_reps: nextMin,
    max_reps: nextMax,
    current_target_weight_kg: nextTargetWeight,
    current_target_reps: clampedTargetReps,
    updated_at: nowIso(),
  };
  await db.progression_settings.put(updated);
  return updated;
}

export async function overrideExerciseRecommendation(
  userId: string,
  exerciseId: string,
  params: { weight_kg: number; reps: number; reason?: string },
  gymIdOverride?: string | null
): Promise<ProgressionSettings> {
  const existing = await getOrCreateProgressionSettings(userId, exerciseId, gymIdOverride);
  const ts = nowIso();
  const reasonText = params.reason?.trim() || 'Manual target override';
  const weightKg = roundWeight(params.weight_kg);
  const reps = Math.max(1, Math.floor(params.reps));

  const updated: ProgressionSettings = {
    ...existing,
    starting_weight_kg: existing.starting_weight_kg ?? weightKg,
    current_target_weight_kg: weightKg,
    current_target_reps: reps,
    manual_override: true,
    manual_override_reason: reasonText,
    last_recommendation_reason: `Manually set to ${weightKg} kg × ${reps} reps (${reasonText}).`,
    last_calculated_at: ts,
    updated_at: ts,
  };

  await db.transaction('rw', db.progression_settings, db.exercise_progression_history, async () => {
    await db.progression_settings.put(updated);
    await db.exercise_progression_history.put({
      id: createId(),
      user_id: userId,
      gym_id: existing.gym_id,
      exercise_id: exerciseId,
      session_id: null,
      completed_exercise_id: null,
      recorded_at: ts,
      prescribed_sets: existing.default_sets,
      actual_sets_data: [],
      previous_target_weight_kg: existing.current_target_weight_kg,
      previous_target_reps: existing.current_target_reps,
      next_recommended_weight_kg: weightKg,
      next_recommended_reps: reps,
      outcome: 'manual_override',
      cycle_completed: false,
      reason: reasonText,
      total_volume_kg: 0,
      best_set_weight_kg: weightKg,
      best_set_reps: reps,
    });
  });

  return updated;
}

// ---------------- PREVIOUS PERFORMANCE LOOKUP ----------------

export async function getPreviousPerformance(
  userId: string,
  exerciseId: string,
  excludeSessionId?: string,
  gymIdOverride?: string | null
): Promise<PreviousPerformanceSnapshot | null> {
  const [ex, prefs, defaultGym] = await Promise.all([
    db.exercises.get(exerciseId),
    ensureUserPreferences(userId),
    ensureDefaultGym(userId),
  ]);
  const shared = isExerciseSharedAcrossGyms(ex?.equipment_type);
  const targetGymId = gymIdOverride ?? prefs.active_gym_id ?? defaultGym.id;

  const completedSessions = await db.workout_sessions
    .where('user_id')
    .equals(userId)
    .and(
      (s) =>
        s.status === 'completed' &&
        s.id !== excludeSessionId &&
        (shared || !targetGymId || s.gym_id === targetGymId)
    )
    .toArray();

  if (completedSessions.length === 0) return null;
  completedSessions.sort((a, b) => new Date(b.completed_at ?? b.started_at).getTime() - new Date(a.completed_at ?? a.started_at).getTime());

  const sessionIds = new Set(completedSessions.map((s) => s.id));
  const candidateExercises = await db.completed_exercises
    .where('exercise_id')
    .equals(exerciseId)
    .and((ce) => ce.user_id === userId && ce.status !== 'skipped' && sessionIds.has(ce.session_id))
    .toArray();

  if (candidateExercises.length === 0) return null;

  const sessionMap = new Map(completedSessions.map((s) => [s.id, s]));
  candidateExercises.sort((a, b) => {
    const sa = sessionMap.get(a.session_id);
    const sb = sessionMap.get(b.session_id);
    return new Date(sb?.completed_at ?? 0).getTime() - new Date(sa?.completed_at ?? 0).getTime();
  });

  for (const ce of candidateExercises) {
    const sets = (await db.completed_sets.where('completed_exercise_id').equals(ce.id).toArray())
      .filter((s) => !s.is_warmup)
      .sort((a, b) => a.set_number - b.set_number);
    if (sets.some((s) => s.is_completed && !s.is_skipped)) {
      const session = sessionMap.get(ce.session_id)!;
      return {
        session_id: session.id,
        recorded_at: session.completed_at ?? session.started_at,
        sets: sets.map((s) => ({
          set_number: s.set_number,
          weight_kg: s.weight_kg,
          reps: s.reps,
          is_completed: s.is_completed,
          is_skipped: s.is_skipped,
        })),
      };
    }
  }
  return null;
}

// ---------------- ACTIVE WORKOUT LIFECYCLE ----------------

export async function startWorkoutSession(
  userId: string,
  params: { templateId?: string | null; workoutDayId?: string | null; customName?: string; gymId?: string | null }
): Promise<HydratedWorkoutSession> {
  // Recover existing active/paused session instead of clobbering it
  const existingActive = await db.workout_sessions
    .where('user_id')
    .equals(userId)
    .and((s) => s.status === 'active' || s.status === 'paused')
    .first();

  if (existingActive) {
    const ces = await db.completed_exercises.where('session_id').equals(existingActive.id).toArray();
    const sets = await db.completed_sets.where('session_id').equals(existingActive.id).toArray();
    return hydrateSession(existingActive, ces, sets);
  }

  const ts = nowIso();
  const [template, day, prefs, defaultGym] = await Promise.all([
    params.templateId ? db.workout_templates.get(params.templateId) : Promise.resolve(null),
    params.workoutDayId ? db.workout_days.get(params.workoutDayId) : Promise.resolve(null),
    ensureUserPreferences(userId),
    ensureDefaultGym(userId),
  ]);

  const resolvedGymId = params.gymId ?? prefs.active_gym_id ?? defaultGym.id;
  const gymObj = (await db.gyms.get(resolvedGymId)) ?? defaultGym;

  const session: WorkoutSession = {
    id: createId(),
    user_id: userId,
    gym_id: gymObj.id,
    gym_name_snapshot: gymObj.name,
    template_id: template?.id ?? null,
    template_name_snapshot: template?.name ?? 'Quick Workout',
    workout_day_id: day?.id ?? null,
    workout_day_name_snapshot: params.customName?.trim() || day?.name || 'Quick Workout',
    workout_type: day?.day_type ?? 'workout',
    status: 'active',
    started_at: ts,
    paused_at: null,
    accumulated_pause_ms: 0,
    completed_at: null,
    duration_seconds: 0,
    total_volume_kg: 0,
    total_sets_completed: 0,
    total_reps_completed: 0,
    total_exercises: 0,
    notes: '',
    updated_at: ts,
  };

  const completedExercisesToInsert: CompletedExercise[] = [];
  const setsToInsert: CompletedSet[] = [];

  if (day && day.day_type === 'workout') {
    const wes = (await db.workout_exercises.where('workout_day_id').equals(day.id).toArray())
      .sort((a, b) => a.order_index - b.order_index);

    for (let i = 0; i < wes.length; i++) {
      const we = wes[i];
      const ex = await db.exercises.get(we.exercise_id);
      if (!ex) continue;
      const prog = await getOrCreateProgressionSettings(userId, ex.id, gymObj.id);
      const prev = await getPreviousPerformance(userId, ex.id, undefined, gymObj.id);
      const targetWeight: number | null =
        prog.current_target_weight_kg ??
        prog.starting_weight_kg ??
        prev?.sets.find((s) => s.is_completed && !s.is_skipped)?.weight_kg ??
        null;
      const targetReps = prog.current_target_reps || prog.min_reps;

      const ceId = createId();
      completedExercisesToInsert.push({
        id: ceId,
        user_id: userId,
        session_id: session.id,
        exercise_id: ex.id,
        exercise_name_snapshot: ex.name,
        primary_muscle_group_snapshot: ex.primary_muscle_group,
        equipment_type_snapshot: ex.equipment_type,
        order_index: i,
        prescribed_sets_count: we.target_sets,
        target_weight_kg_snapshot: targetWeight,
        target_reps_snapshot: targetReps,
        previous_summary_snapshot: prev,
        status: 'pending',
        notes: we.notes || '',
        created_at: ts,
        updated_at: ts,
      });

      for (let sIdx = 1; sIdx <= we.target_sets; sIdx++) {
        setsToInsert.push({
          id: createId(),
          user_id: userId,
          session_id: session.id,
          completed_exercise_id: ceId,
          exercise_id: ex.id,
          set_number: sIdx,
          weight_kg: roundWeight(targetWeight ?? 0),
          reps: targetReps,
          is_completed: false,
          is_skipped: false,
          is_warmup: false,
          completed_at: null,
          notes: '',
          created_at: ts,
          updated_at: ts,
        });
      }
    }
  }

  session.total_exercises = completedExercisesToInsert.length;

  await db.transaction('rw', db.workout_sessions, db.completed_exercises, db.completed_sets, async () => {
    await db.workout_sessions.put(session);
    if (completedExercisesToInsert.length > 0) await db.completed_exercises.bulkPut(completedExercisesToInsert);
    if (setsToInsert.length > 0) await db.completed_sets.bulkPut(setsToInsert);
  });

  return hydrateSession(session, completedExercisesToInsert, setsToInsert);
}

export async function logRestDayComplete(
  userId: string,
  templateId: string,
  dayId: string,
  notes = ''
): Promise<{ nextDay: WorkoutDay | null }> {
  const template = await db.workout_templates.get(templateId);
  const day = await db.workout_days.get(dayId);
  if (!template || template.user_id !== userId || !day || day.user_id !== userId) {
    throw new Error('Rest block not found');
  }

  const ts = nowIso();
  const [prefs, defaultGym] = await Promise.all([ensureUserPreferences(userId), ensureDefaultGym(userId)]);
  const gymObj = (prefs.active_gym_id ? await db.gyms.get(prefs.active_gym_id) : null) ?? defaultGym;
  const session: WorkoutSession = {
    id: createId(),
    user_id: userId,
    gym_id: gymObj.id,
    gym_name_snapshot: gymObj.name,
    template_id: template.id,
    template_name_snapshot: template.name,
    workout_day_id: day.id,
    workout_day_name_snapshot: day.name,
    workout_type: 'rest',
    status: 'completed',
    started_at: ts,
    paused_at: null,
    accumulated_pause_ms: 0,
    completed_at: ts,
    duration_seconds: 0,
    total_volume_kg: 0,
    total_sets_completed: 0,
    total_reps_completed: 0,
    total_exercises: 0,
    notes: notes.trim() || 'Completed rest & recovery block.',
    updated_at: ts,
  };

  const days = await db.workout_days.where('template_id').equals(templateId).toArray();
  const { nextDayId, nextPosition, nextDay } = computeNextCycleCursor(days, dayId, template.cycle_position);

  await db.transaction('rw', db.workout_sessions, db.workout_templates, db.user_preferences, async () => {
    await db.workout_sessions.put(session);
    await db.workout_templates.update(templateId, {
      cycle_cursor_day_id: nextDayId,
      cycle_position: nextPosition,
      updated_at: ts,
    });
    const prefs = await ensureUserPreferences(userId);
    await db.user_preferences.put({ ...prefs, last_completed_day_id: dayId, updated_at: ts });
  });

  return { nextDay };
}

/**
 * Logs an unscheduled rest/recovery day without advancing the workout cycle pointer.
 * Keeps streak & monthly consistency accurate when taking flexible days off (e.g., busy Tuesday or Sat/Sun).
 */
export async function logUnscheduledRestDay(
  userId: string,
  templateNameSnapshot = 'Recovery',
  notes = '',
  targetDateIso?: string
): Promise<WorkoutSession> {
  const ts = targetDateIso || nowIso();
  const [prefs, defaultGym] = await Promise.all([ensureUserPreferences(userId), ensureDefaultGym(userId)]);
  const gymObj = (prefs.active_gym_id ? await db.gyms.get(prefs.active_gym_id) : null) ?? defaultGym;
  const session: WorkoutSession = {
    id: createId(),
    user_id: userId,
    gym_id: gymObj.id,
    gym_name_snapshot: gymObj.name,
    template_id: null,
    template_name_snapshot: templateNameSnapshot,
    workout_day_id: null,
    workout_day_name_snapshot: 'Rest Day',
    workout_type: 'rest',
    status: 'completed',
    started_at: ts,
    paused_at: null,
    accumulated_pause_ms: 0,
    completed_at: ts,
    duration_seconds: 0,
    total_volume_kg: 0,
    total_sets_completed: 0,
    total_reps_completed: 0,
    total_exercises: 0,
    notes: notes.trim() || 'Flexible rest & recovery day.',
    updated_at: nowIso(),
  };
  await db.workout_sessions.put(session);
  return session;
}

export async function logBodyweightEntry(
  userId: string,
  weightKg: number,
  notes = ''
): Promise<UserPreferences> {
  const prefs = await ensureUserPreferences(userId);
  const ts = nowIso();
  const cleanWeight = roundWeight(Math.max(20, Math.min(400, weightKg)));
  const entry = {
    id: createId(),
    weight_kg: cleanWeight,
    recorded_at: ts,
    ...(notes.trim() ? { notes: notes.trim() } : {}),
  };
  const nextLog = [entry, ...(prefs.bodyweight_log ?? [])].slice(0, 500);
  const updated: UserPreferences = {
    ...prefs,
    bodyweight_kg: cleanWeight,
    bodyweight_log: nextLog,
    updated_at: ts,
  };
  await db.user_preferences.put(updated);
  return updated;
}

export async function deleteBodyweightEntry(
  userId: string,
  entryId: string
): Promise<UserPreferences> {
  const prefs = await ensureUserPreferences(userId);
  const nextLog = (prefs.bodyweight_log ?? [])
    .filter((e) => e.id !== entryId)
    .sort((a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime());
  const updated: UserPreferences = {
    ...prefs,
    bodyweight_kg: nextLog[0]?.weight_kg ?? null,
    bodyweight_log: nextLog,
    updated_at: nowIso(),
  };
  await db.user_preferences.put(updated);
  return updated;
}

export async function applyWarmupSetsToActiveExercise(
  userId: string,
  completedExerciseId: string,
  warmups: Array<{ weight_kg: number; reps: number }>
): Promise<void> {
  if (warmups.length === 0) return;
  const ce = await db.completed_exercises.get(completedExerciseId);
  if (!ce || ce.user_id !== userId) return;
  const session = await db.workout_sessions.get(ce.session_id);
  if (!session || session.status === 'completed') return;
  const ts = nowIso();

  await db.transaction('rw', db.completed_sets, async () => {
    const allSets = await db.completed_sets
      .where('completed_exercise_id')
      .equals(completedExerciseId)
      .toArray();
    const oldWarmups = allSets.filter((s) => s.is_warmup);
    const workingSets = allSets
      .filter((s) => !s.is_warmup)
      .sort((a, b) => a.set_number - b.set_number);

    if (oldWarmups.length > 0) {
      await db.completed_sets.bulkDelete(oldWarmups.map((s) => s.id));
    }

    const newWarmups: CompletedSet[] = warmups.map((w, idx) => ({
      id: createId(),
      user_id: userId,
      session_id: session.id,
      completed_exercise_id: completedExerciseId,
      exercise_id: ce.exercise_id,
      set_number: idx + 1,
      weight_kg: roundWeight(Math.max(0, w.weight_kg)),
      reps: Math.max(1, Math.floor(w.reps)),
      is_completed: false,
      is_skipped: false,
      is_warmup: true,
      effort: null,
      completed_at: null,
      notes: 'Warm-up',
      created_at: ts,
      updated_at: ts,
    }));

    const renumberedWorking = workingSets.map((s, idx) => ({
      ...s,
      set_number: newWarmups.length + idx + 1,
      updated_at: ts,
    }));

    await db.completed_sets.bulkPut([...newWarmups, ...renumberedWorking]);
  });
}

export async function clearWarmupSetsFromActiveExercise(
  userId: string,
  completedExerciseId: string
): Promise<void> {
  const ce = await db.completed_exercises.get(completedExerciseId);
  if (!ce || ce.user_id !== userId) return;
  const session = await db.workout_sessions.get(ce.session_id);
  if (!session || session.status === 'completed') return;
  const ts = nowIso();

  await db.transaction('rw', db.completed_sets, async () => {
    const allSets = await db.completed_sets
      .where('completed_exercise_id')
      .equals(completedExerciseId)
      .toArray();
    const warmups = allSets.filter((s) => s.is_warmup);
    const workingSets = allSets
      .filter((s) => !s.is_warmup)
      .sort((a, b) => a.set_number - b.set_number);

    if (warmups.length > 0) {
      await db.completed_sets.bulkDelete(warmups.map((s) => s.id));
    }
    const renumbered = workingSets.map((s, idx) => ({
      ...s,
      set_number: idx + 1,
      updated_at: ts,
    }));
    if (renumbered.length > 0) {
      await db.completed_sets.bulkPut(renumbered);
    }
  });
}

export async function addExerciseToActiveSession(
  userId: string,
  sessionId: string,
  exerciseId: string,
  targetSetsOverride?: number
): Promise<void> {
  const session = await db.workout_sessions.get(sessionId);
  if (!session || session.user_id !== userId || (session.status !== 'active' && session.status !== 'paused')) return;
  const ex = await db.exercises.get(exerciseId);
  if (!ex) return;

  const prog = await getOrCreateProgressionSettings(userId, exerciseId, session.gym_id);
  const prev = await getPreviousPerformance(userId, exerciseId, sessionId, session.gym_id);
  const existingCes = await db.completed_exercises.where('session_id').equals(sessionId).toArray();
  const prescribed = Math.max(1, targetSetsOverride ?? prog.default_sets ?? 3);
  const targetWeight: number | null =
    prog.current_target_weight_kg ??
    prog.starting_weight_kg ??
    prev?.sets.find((s) => s.is_completed && !s.is_skipped)?.weight_kg ??
    null;
  const targetReps = prog.current_target_reps || prog.min_reps;

  const ts = nowIso();
  const ceId = createId();
  const ce: CompletedExercise = {
    id: ceId,
    user_id: userId,
    session_id: sessionId,
    exercise_id: exerciseId,
    exercise_name_snapshot: ex.name,
    primary_muscle_group_snapshot: ex.primary_muscle_group,
    equipment_type_snapshot: ex.equipment_type,
    order_index: existingCes.length,
    prescribed_sets_count: prescribed,
    target_weight_kg_snapshot: targetWeight,
    target_reps_snapshot: targetReps,
    previous_summary_snapshot: prev,
    status: 'pending',
    notes: '',
    created_at: ts,
    updated_at: ts,
  };

  const sets: CompletedSet[] = Array.from({ length: prescribed }, (_, idx) => ({
    id: createId(),
    user_id: userId,
    session_id: sessionId,
    completed_exercise_id: ceId,
    exercise_id: exerciseId,
    set_number: idx + 1,
    weight_kg: roundWeight(targetWeight ?? 0),
    reps: targetReps,
    is_completed: false,
    is_skipped: false,
    is_warmup: false,
    completed_at: null,
    notes: '',
    created_at: ts,
    updated_at: ts,
  }));

  await db.transaction('rw', db.workout_sessions, db.completed_exercises, db.completed_sets, async () => {
    await db.completed_exercises.put(ce);
    await db.completed_sets.bulkPut(sets);
    await db.workout_sessions.update(sessionId, {
      total_exercises: existingCes.length + 1,
      updated_at: ts,
    });
  });
}

export async function switchActiveSessionGym(
  userId: string,
  sessionId: string,
  newGymId: string
): Promise<void> {
  const session = await db.workout_sessions.get(sessionId);
  const gym = await db.gyms.get(newGymId);
  if (!session || session.user_id !== userId || !gym || gym.user_id !== userId) return;
  if (session.status === 'completed' || session.gym_id === newGymId) return;

  const ts = nowIso();
  const ces = await db.completed_exercises.where('session_id').equals(sessionId).toArray();

  await db.workout_sessions.update(sessionId, {
    gym_id: gym.id,
    gym_name_snapshot: gym.name,
    updated_at: ts,
  });

  // Also remember this gym as active for future workouts
  const prefs = await ensureUserPreferences(userId);
  await db.user_preferences.put({ ...prefs, active_gym_id: gym.id, updated_at: ts });

  // Refresh targets/previous performance for gym-specific exercises only (leave Dumbbell/Barbell untouched)
  for (const ce of ces) {
    if (isExerciseSharedAcrossGyms(ce.equipment_type_snapshot)) continue;
    const prog = await getOrCreateProgressionSettings(userId, ce.exercise_id, gym.id);
    const prev = await getPreviousPerformance(userId, ce.exercise_id, sessionId, gym.id);
    const targetWeight: number | null =
      prog.current_target_weight_kg ??
      prog.starting_weight_kg ??
      prev?.sets.find((s) => s.is_completed && !s.is_skipped)?.weight_kg ??
      null;
    const targetReps = prog.current_target_reps || prog.min_reps;

    await db.completed_exercises.update(ce.id, {
      target_weight_kg_snapshot: targetWeight,
      target_reps_snapshot: targetReps,
      previous_summary_snapshot: prev,
      updated_at: ts,
    });

    const sets = await db.completed_sets.where('completed_exercise_id').equals(ce.id).toArray();
    for (const s of sets) {
      if (!s.is_completed && !s.is_skipped) {
        await db.completed_sets.update(s.id, {
          weight_kg: roundWeight(targetWeight ?? 0),
          reps: targetReps,
          updated_at: ts,
        });
      }
    }
  }
}

export async function swapExerciseInActiveSession(
  userId: string,
  completedExerciseId: string,
  newExerciseId: string,
  makePermanent = false
): Promise<void> {
  const ce = await db.completed_exercises.get(completedExerciseId);
  if (!ce || ce.user_id !== userId) return;
  const session = await db.workout_sessions.get(ce.session_id);
  if (!session || session.user_id !== userId || session.status === 'completed') return;
  const newEx = await db.exercises.get(newExerciseId);
  if (!newEx || ce.exercise_id === newExerciseId) return;

  const prog = await getOrCreateProgressionSettings(userId, newExerciseId, session.gym_id);
  const prev = await getPreviousPerformance(userId, newExerciseId, session.id, session.gym_id);
  const targetWeight: number | null =
    prog.current_target_weight_kg ??
    prog.starting_weight_kg ??
    prev?.sets.find((s) => s.is_completed && !s.is_skipped)?.weight_kg ??
    null;
  const targetReps = prog.current_target_reps || prog.min_reps;

  const originalId = ce.replaced_exercise_id_snapshot ?? ce.exercise_id;
  const originalName = ce.replaced_exercise_name_snapshot ?? ce.exercise_name_snapshot;
  const isBackToOriginal = newExerciseId === originalId;

  const ts = nowIso();
  await db.transaction(
    'rw',
    [db.completed_exercises, db.completed_sets, db.workout_exercises, db.workout_sessions],
    async () => {
      if (makePermanent && session.workout_day_id) {
        const dayWes = await db.workout_exercises
          .where('workout_day_id')
          .equals(session.workout_day_id)
          .and((we) => we.user_id === userId)
          .toArray();
        const match = dayWes.find((we) => we.exercise_id === originalId || we.exercise_id === ce.exercise_id);
        if (match) {
          await db.workout_exercises.update(match.id, {
            exercise_id: newExerciseId,
            updated_at: ts,
          });
        }
      }

      await db.completed_exercises.update(ce.id, {
        exercise_id: newEx.id,
        exercise_name_snapshot: newEx.name,
        primary_muscle_group_snapshot: newEx.primary_muscle_group,
        equipment_type_snapshot: newEx.equipment_type,
        replaced_exercise_id_snapshot: makePermanent || isBackToOriginal ? null : originalId,
        replaced_exercise_name_snapshot: makePermanent || isBackToOriginal ? null : originalName,
        target_weight_kg_snapshot: targetWeight,
        target_reps_snapshot: targetReps,
        previous_summary_snapshot: prev,
        status: 'pending',
        updated_at: ts,
      });

      const sets = (
        await db.completed_sets.where('completed_exercise_id').equals(ce.id).toArray()
      ).sort((a, b) => a.set_number - b.set_number);

      for (const s of sets) {
        await db.completed_sets.update(s.id, {
          exercise_id: newEx.id,
          weight_kg: roundWeight(targetWeight ?? 0),
          reps: targetReps,
          is_completed: false,
          is_skipped: false,
          completed_at: null,
          updated_at: ts,
        });
      }

      await db.workout_sessions.update(session.id, { updated_at: ts });
    }
  );
}

export async function revertSwappedExerciseInActiveSession(
  userId: string,
  completedExerciseId: string
): Promise<void> {
  const ce = await db.completed_exercises.get(completedExerciseId);
  if (!ce || ce.user_id !== userId || !ce.replaced_exercise_id_snapshot) return;
  await swapExerciseInActiveSession(userId, completedExerciseId, ce.replaced_exercise_id_snapshot, false);
}

export async function makeSwappedExercisePermanent(
  userId: string,
  completedExerciseId: string
): Promise<boolean> {
  const ce = await db.completed_exercises.get(completedExerciseId);
  if (!ce || ce.user_id !== userId || !ce.replaced_exercise_id_snapshot) return false;
  const session = await db.workout_sessions.get(ce.session_id);
  if (!session || session.user_id !== userId || !session.workout_day_id) return false;

  const ts = nowIso();
  const originalId = ce.replaced_exercise_id_snapshot;
  let updated = false;

  await db.transaction('rw', [db.workout_exercises, db.completed_exercises], async () => {
    const dayWes = await db.workout_exercises
      .where('workout_day_id')
      .equals(session.workout_day_id!)
      .and((we) => we.user_id === userId)
      .toArray();
    const match = dayWes.find((we) => we.exercise_id === originalId);
    if (match) {
      await db.workout_exercises.update(match.id, {
        exercise_id: ce.exercise_id,
        updated_at: ts,
      });
      updated = true;
    }
    await db.completed_exercises.update(ce.id, {
      replaced_exercise_id_snapshot: null,
      replaced_exercise_name_snapshot: null,
      updated_at: ts,
    });
  });

  return updated;
}

export async function removeExerciseFromActiveSession(
  userId: string,
  completedExerciseId: string
): Promise<void> {
  const ce = await db.completed_exercises.get(completedExerciseId);
  if (!ce || ce.user_id !== userId) return;
  const session = await db.workout_sessions.get(ce.session_id);
  if (!session || session.status === 'completed') return;

  const ts = nowIso();
  await db.transaction('rw', db.workout_sessions, db.completed_exercises, db.completed_sets, async () => {
    await db.completed_sets.where('completed_exercise_id').equals(completedExerciseId).delete();
    await db.completed_exercises.delete(completedExerciseId);
    const remaining = (await db.completed_exercises.where('session_id').equals(ce.session_id).toArray())
      .sort((a, b) => a.order_index - b.order_index);
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i].order_index !== i) {
        await db.completed_exercises.update(remaining[i].id, { order_index: i, updated_at: ts });
      }
    }
    await db.workout_sessions.update(ce.session_id, {
      total_exercises: remaining.length,
      updated_at: ts,
    });
  });
}

export async function reorderActiveSessionExercises(
  userId: string,
  sessionId: string,
  orderedCompletedExerciseIds: string[]
): Promise<void> {
  const session = await db.workout_sessions.get(sessionId);
  if (!session || session.user_id !== userId || session.status === 'completed') return;
  const ts = nowIso();
  await db.transaction('rw', db.completed_exercises, async () => {
    for (let i = 0; i < orderedCompletedExerciseIds.length; i++) {
      await db.completed_exercises.update(orderedCompletedExerciseIds[i], {
        order_index: i,
        updated_at: ts,
      });
    }
  });
}

export async function updateActiveExerciseMeta(
  userId: string,
  completedExerciseId: string,
  patch: Partial<Pick<CompletedExercise, 'notes' | 'status' | 'prescribed_sets_count'>>
): Promise<void> {
  const ce = await db.completed_exercises.get(completedExerciseId);
  if (!ce || ce.user_id !== userId) return;
  await db.completed_exercises.update(completedExerciseId, { ...patch, updated_at: nowIso() });
}

export async function addSetToActiveExercise(
  userId: string,
  completedExerciseId: string,
  copyLast = true
): Promise<CompletedSet> {
  const ce = await db.completed_exercises.get(completedExerciseId);
  if (!ce || ce.user_id !== userId) throw new Error('Exercise not found');
  const existing = (await db.completed_sets.where('completed_exercise_id').equals(completedExerciseId).toArray())
    .sort((a, b) => a.set_number - b.set_number);
  const last = existing[existing.length - 1];
  const ts = nowIso();
  const newSet: CompletedSet = {
    id: createId(),
    user_id: userId,
    session_id: ce.session_id,
    completed_exercise_id: completedExerciseId,
    exercise_id: ce.exercise_id,
    set_number: existing.length + 1,
    weight_kg: copyLast && last ? last.weight_kg : roundWeight(ce.target_weight_kg_snapshot ?? 0),
    reps: copyLast && last ? last.reps : ce.target_reps_snapshot ?? 8,
    is_completed: false,
    is_skipped: false,
    is_warmup: false,
    completed_at: null,
    notes: '',
    created_at: ts,
    updated_at: ts,
  };
  await db.completed_sets.put(newSet);
  return newSet;
}

export async function removeSetFromActiveExercise(userId: string, setId: string): Promise<void> {
  const target = await db.completed_sets.get(setId);
  if (!target || target.user_id !== userId) return;
  const session = await db.workout_sessions.get(target.session_id);
  if (!session || session.status === 'completed') return;

  const ts = nowIso();
  await db.transaction('rw', db.completed_sets, async () => {
    await db.completed_sets.delete(setId);
    const remaining = (
      await db.completed_sets.where('completed_exercise_id').equals(target.completed_exercise_id).toArray()
    ).sort((a, b) => a.set_number - b.set_number);
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i].set_number !== i + 1) {
        await db.completed_sets.update(remaining[i].id, { set_number: i + 1, updated_at: ts });
      }
    }
  });
}

export async function updateActiveSet(
  userId: string,
  setId: string,
  patch: Partial<Pick<CompletedSet, 'weight_kg' | 'reps' | 'is_completed' | 'is_skipped' | 'is_warmup' | 'effort' | 'notes'>>
): Promise<CompletedSet | null> {
  const target = await db.completed_sets.get(setId);
  if (!target || target.user_id !== userId) return null;
  const session = await db.workout_sessions.get(target.session_id);
  if (!session || session.status === 'completed') return null;

  const ts = nowIso();
  const isCompleted = patch.is_skipped ? false : (patch.is_completed ?? target.is_completed);
  const isSkipped = patch.is_completed ? false : (patch.is_skipped ?? target.is_skipped);

  const updated: CompletedSet = {
    ...target,
    ...patch,
    weight_kg: patch.weight_kg !== undefined ? roundWeight(Math.max(0, patch.weight_kg)) : target.weight_kg,
    reps: patch.reps !== undefined ? Math.max(0, Math.floor(patch.reps)) : target.reps,
    is_completed: isCompleted,
    is_skipped: isSkipped,
    completed_at: isCompleted ? (target.completed_at ?? ts) : null,
    updated_at: ts,
  };

  await db.transaction('rw', db.completed_sets, db.completed_exercises, db.workout_sessions, async () => {
    await db.completed_sets.put(updated);

    // Update parent exercise live status
    const siblingSets = await db.completed_sets
      .where('completed_exercise_id')
      .equals(target.completed_exercise_id)
      .toArray();
    const ce = await db.completed_exercises.get(target.completed_exercise_id);
    if (ce && ce.status !== 'skipped') {
      const working = siblingSets.filter((s) => !s.is_warmup);
      const completedCount = working.filter((s) => s.is_completed).length;
      const allResolved = working.length > 0 && working.every((s) => s.is_completed || s.is_skipped);
      const nextStatus = allResolved
        ? 'completed'
        : completedCount > 0 || working.some((s) => s.is_skipped)
        ? 'in_progress'
        : 'pending';
      await db.completed_exercises.update(ce.id, { status: nextStatus, updated_at: ts });
    }
    await db.workout_sessions.update(target.session_id, { updated_at: ts });
  });

  return updated;
}

export async function updateActiveSessionNotes(userId: string, sessionId: string, notes: string): Promise<void> {
  const session = await db.workout_sessions.get(sessionId);
  if (!session || session.user_id !== userId || session.status === 'completed') return;
  await db.workout_sessions.update(sessionId, { notes, updated_at: nowIso() });
}

export async function togglePauseActiveSession(userId: string, sessionId: string): Promise<void> {
  const session = await db.workout_sessions.get(sessionId);
  if (!session || session.user_id !== userId) return;
  const now = Date.now();
  const ts = nowIso();
  if (session.status === 'active') {
    await db.workout_sessions.update(sessionId, { status: 'paused', paused_at: ts, updated_at: ts });
  } else if (session.status === 'paused') {
    const pausedMs = session.paused_at ? Math.max(0, now - new Date(session.paused_at).getTime()) : 0;
    await db.workout_sessions.update(sessionId, {
      status: 'active',
      paused_at: null,
      accumulated_pause_ms: (session.accumulated_pause_ms || 0) + pausedMs,
      updated_at: ts,
    });
  }
}

export async function cancelActiveSession(userId: string, sessionId: string): Promise<void> {
  const session = await db.workout_sessions.get(sessionId);
  if (!session || session.user_id !== userId || session.status === 'completed') return;
  const ts = nowIso();
  await db.transaction('rw', db.workout_sessions, db.completed_exercises, db.completed_sets, async () => {
    await db.completed_sets.where('session_id').equals(sessionId).delete();
    await db.completed_exercises.where('session_id').equals(sessionId).delete();
    await db.workout_sessions.delete(sessionId);
    // Notice: cancelling does NOT advance the cycle cursor or touch progression/history!
    void ts;
  });
}

export async function deleteWorkoutSession(userId: string, sessionId: string): Promise<void> {
  const target = await db.workout_sessions.get(sessionId);
  if (!target || target.user_id !== userId) return;

  const ts = nowIso();

  await db.transaction(
    'rw',
    [
      db.workout_sessions,
      db.completed_exercises,
      db.completed_sets,
      db.exercise_progression_history,
      db.personal_records,
      db.progression_settings,
      db.workout_templates,
      db.workout_days,
      db.user_preferences,
    ],
    async () => {
      // Find all exercises + gym scopes whose progression history was written by this session
      const sessionHistoryRows = await db.exercise_progression_history
        .where('session_id')
        .equals(sessionId)
        .and((h) => h.user_id === userId)
        .toArray();
      const affectedPairs = Array.from(
        new Map(sessionHistoryRows.map((h) => [`${h.gym_id}::${h.exercise_id}`, { gymId: h.gym_id, exerciseId: h.exercise_id }])).values()
      );

      // Check whether this was the latest completed session for its template
      let wasLatestForTemplate = false;
      if (target.status === 'completed' && target.template_id) {
        const templateCompleted = (
          await db.workout_sessions
            .where('user_id')
            .equals(userId)
            .and((s) => s.status === 'completed' && s.template_id === target.template_id)
            .toArray()
        ).sort(
          (a, b) =>
            new Date(b.completed_at ?? b.started_at).getTime() -
            new Date(a.completed_at ?? a.started_at).getTime()
        );
        wasLatestForTemplate = templateCompleted[0]?.id === sessionId;
      }

      // Delete session and all dependent records atomically
      await db.completed_sets.where('session_id').equals(sessionId).and((r) => r.user_id === userId).delete();
      await db.completed_exercises.where('session_id').equals(sessionId).and((r) => r.user_id === userId).delete();
      await db.exercise_progression_history.where('session_id').equals(sessionId).and((r) => r.user_id === userId).delete();
      await db.personal_records.where('session_id').equals(sessionId).and((r) => r.user_id === userId).delete();
      await db.workout_sessions.delete(sessionId);

      // Recompute progression_settings for affected (gym, exercise) pairs from remaining history
      for (const { gymId, exerciseId } of affectedPairs) {
        const prog = await db.progression_settings
          .where('[user_id+gym_id+exercise_id]')
          .equals([userId, gymId, exerciseId])
          .first();
        if (!prog) continue;

        const remainingHistory = (
          await db.exercise_progression_history
            .where('[user_id+gym_id+exercise_id]')
            .equals([userId, gymId, exerciseId])
            .toArray()
        ).sort((a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime());

        if (remainingHistory.length > 0) {
          const latest = remainingHistory[0];
          await db.progression_settings.update(prog.id, {
            current_target_weight_kg: latest.next_recommended_weight_kg,
            current_target_reps: latest.next_recommended_reps,
            manual_override: latest.outcome === 'manual_override',
            manual_override_reason: latest.outcome === 'manual_override' ? latest.reason : null,
            last_recommendation_reason: latest.reason,
            last_calculated_at: latest.recorded_at,
            updated_at: ts,
          });
        } else {
          await db.progression_settings.update(prog.id, {
            starting_weight_kg: null,
            current_target_weight_kg: null,
            current_target_reps: prog.min_reps,
            manual_override: false,
            manual_override_reason: null,
            last_recommendation_reason: null,
            last_calculated_at: null,
            updated_at: ts,
          });
        }
      }

      // If this was the most recent completed session for the template, roll back its cycle cursor
      if (wasLatestForTemplate && target.template_id && target.workout_day_id) {
        const template = await db.workout_templates.get(target.template_id);
        if (template && template.user_id === userId) {
          const days = (await db.workout_days.where('template_id').equals(template.id).toArray())
            .sort((a, b) => a.order_index - b.order_index);
          const idx = days.findIndex((d) => d.id === target.workout_day_id);
          if (idx !== -1) {
            await db.workout_templates.update(template.id, {
              cycle_cursor_day_id: target.workout_day_id,
              cycle_position: idx,
              updated_at: ts,
            });
          }
        }
      }

      // Keep user_preferences.last_completed_day_id consistent
      const prefs = await ensureUserPreferences(userId);
      if (prefs.last_completed_day_id === target.workout_day_id) {
        const latestRemaining = (
          await db.workout_sessions
            .where('user_id')
            .equals(userId)
            .and((s) => s.status === 'completed')
            .toArray()
        ).sort(
          (a, b) =>
            new Date(b.completed_at ?? b.started_at).getTime() -
            new Date(a.completed_at ?? a.started_at).getTime()
        )[0];
        await db.user_preferences.put({
          ...prefs,
          last_completed_day_id: latestRemaining?.workout_day_id ?? null,
          updated_at: ts,
        });
      }
    }
  );
}

// ---------------- EDIT COMPLETED WORKOUT (WITH FULL HISTORY & PR REBUILD) ----------------

export interface EditedSetInput {
  id?: string;
  set_number: number;
  weight_kg: number;
  reps: number;
  is_completed: boolean;
  is_skipped: boolean;
  is_warmup?: boolean;
  effort?: CompletedSet['effort'];
}

export interface EditedExerciseInput {
  id?: string;
  exercise_id: string;
  replaced_exercise_id_snapshot?: string | null;
  replaced_exercise_name_snapshot?: string | null;
  prescribed_sets_count: number;
  status: CompletedExercise['status'];
  notes: string;
  sets: EditedSetInput[];
}

export async function updateCompletedWorkoutSession(
  userId: string,
  sessionId: string,
  payload: {
    notes: string;
    exercises: EditedExerciseInput[];
  }
): Promise<HydratedWorkoutSession> {
  const session = await db.workout_sessions.get(sessionId);
  if (!session || session.user_id !== userId) throw new Error('Workout session not found');
  if (session.status !== 'completed') throw new Error('Only completed workouts can be edited here');
  if (session.workout_type !== 'workout') throw new Error('Rest days cannot be edited');

  const ts = nowIso();
  const prefs = await ensureUserPreferences(userId);
  const offlineSuggestionsEnabled = prefs.offline_suggestions_enabled !== false;

  await db.transaction(
    'rw',
    [
      db.workout_sessions,
      db.completed_exercises,
      db.completed_sets,
      db.exercise_progression_history,
      db.personal_records,
      db.progression_settings,
      db.workout_templates,
      db.exercises,
      db.user_preferences,
      db.gyms,
    ],
    async () => {
      const oldCes = await db.completed_exercises
        .where('session_id')
        .equals(sessionId)
        .and((r) => r.user_id === userId)
        .toArray();
      const oldCeMap = new Map(oldCes.map((ce) => [ce.id, ce]));

      const allAffectedPairs = new Map<string, { gymKey: string; exerciseId: string }>();
      for (const ce of oldCes) {
        const gKey = resolveProgressionGymKey(ce.equipment_type_snapshot, session.gym_id);
        allAffectedPairs.set(`${gKey}::${ce.exercise_id}`, { gymKey: gKey, exerciseId: ce.exercise_id });
      }

      const newCes: CompletedExercise[] = [];
      const newSets: CompletedSet[] = [];
      let totalVolumeKg = 0;
      let totalSetsCompleted = 0;
      let totalRepsCompleted = 0;
      let totalActiveExercisesCount = 0;

      for (let idx = 0; idx < payload.exercises.length; idx++) {
        const inputEx = payload.exercises[idx];
        const exDef = await db.exercises.get(inputEx.exercise_id);
        const existingCe = inputEx.id ? oldCeMap.get(inputEx.id) : undefined;
        if (!exDef && !existingCe) continue;

        const eqType = exDef?.equipment_type ?? existingCe!.equipment_type_snapshot;
        const exName = exDef?.name ?? existingCe!.exercise_name_snapshot;
        const muscle = exDef?.primary_muscle_group ?? existingCe!.primary_muscle_group_snapshot;
        const gKey = resolveProgressionGymKey(eqType, session.gym_id);
        allAffectedPairs.set(`${gKey}::${inputEx.exercise_id}`, {
          gymKey: gKey,
          exerciseId: inputEx.exercise_id,
        });

        const ceId = existingCe?.id ?? createId();
        const normalizedSets = [...inputEx.sets]
          .sort((a, b) => a.set_number - b.set_number)
          .map((s, sIdx): CompletedSet => {
            const isSkipped = Boolean(s.is_skipped);
            const isCompleted = isSkipped ? false : Boolean(s.is_completed);
            const weightKg = roundWeight(Math.max(0, s.weight_kg));
            const reps = Math.max(0, Math.floor(s.reps));
            return {
              id: s.id || createId(),
              user_id: userId,
              session_id: sessionId,
              completed_exercise_id: ceId,
              exercise_id: inputEx.exercise_id,
              set_number: sIdx + 1,
              weight_kg: weightKg,
              reps,
              is_completed: isCompleted,
              is_skipped: isSkipped,
              is_warmup: Boolean(s.is_warmup),
              effort: s.effort ?? null,
              completed_at: isCompleted ? (session.completed_at ?? ts) : null,
              notes: '',
              created_at: existingCe?.created_at ?? ts,
              updated_at: ts,
            };
          });

        const workingSets = normalizedSets.filter((s) => !s.is_warmup);
        const completedWorking = workingSets.filter((s) => s.is_completed && !s.is_skipped && s.reps > 0);
        const exStatus: CompletedExercise['status'] =
          inputEx.status === 'skipped'
            ? 'skipped'
            : completedWorking.length > 0
            ? 'completed'
            : 'pending';

        if (exStatus !== 'skipped' && completedWorking.length > 0) {
          totalActiveExercisesCount += 1;
          totalVolumeKg += completedWorking.reduce((sum, s) => sum + s.weight_kg * s.reps, 0);
          totalSetsCompleted += completedWorking.length;
          totalRepsCompleted += completedWorking.reduce((sum, s) => sum + s.reps, 0);
        }

        const prescribedCount = Math.max(
          1,
          Math.min(
            inputEx.prescribed_sets_count || workingSets.length || 1,
            Math.max(1, workingSets.length)
          )
        );
        const sameExerciseAsOld = existingCe && existingCe.exercise_id === inputEx.exercise_id;

        newCes.push({
          id: ceId,
          user_id: userId,
          session_id: sessionId,
          exercise_id: inputEx.exercise_id,
          exercise_name_snapshot: exName,
          primary_muscle_group_snapshot: muscle,
          equipment_type_snapshot: eqType,
          replaced_exercise_id_snapshot: inputEx.replaced_exercise_id_snapshot ?? null,
          replaced_exercise_name_snapshot: inputEx.replaced_exercise_name_snapshot ?? null,
          order_index: idx,
          prescribed_sets_count: prescribedCount,
          target_weight_kg_snapshot: sameExerciseAsOld ? existingCe.target_weight_kg_snapshot : null,
          target_reps_snapshot: sameExerciseAsOld ? existingCe.target_reps_snapshot : null,
          previous_summary_snapshot: sameExerciseAsOld ? existingCe.previous_summary_snapshot : null,
          status: exStatus,
          notes: (inputEx.notes ?? '').trim(),
          created_at: existingCe?.created_at ?? ts,
          updated_at: ts,
        });
        newSets.push(...normalizedSets);
      }

      // Replace session exercises & sets atomically
      await db.completed_sets.where('session_id').equals(sessionId).and((r) => r.user_id === userId).delete();
      await db.completed_exercises.where('session_id').equals(sessionId).and((r) => r.user_id === userId).delete();
      if (newCes.length > 0) await db.completed_exercises.bulkPut(newCes);
      if (newSets.length > 0) await db.completed_sets.bulkPut(newSets);

      await db.workout_sessions.update(sessionId, {
        notes: payload.notes.trim(),
        total_volume_kg: roundWeight(totalVolumeKg),
        total_sets_completed: totalSetsCompleted,
        total_reps_completed: totalRepsCompleted,
        total_exercises: totalActiveExercisesCount,
        updated_at: ts,
      });

      // Rebuild progression history, targets & personal records chronologically for every affected (gymKey, exerciseId)
      const allCompletedSessions = (
        await db.workout_sessions
          .where('user_id')
          .equals(userId)
          .and((s) => s.status === 'completed' && s.workout_type === 'workout')
          .toArray()
      ).sort(
        (a, b) =>
          new Date(a.completed_at ?? a.started_at).getTime() -
          new Date(b.completed_at ?? b.started_at).getTime()
      );
      const templatesMap = new Map(
        (await db.workout_templates.where('user_id').equals(userId).toArray()).map((t) => [t.id, t])
      );

      for (const { gymKey, exerciseId } of allAffectedPairs.values()) {
        const isShared = gymKey === SHARED_GYM_ID;
        const exDef = await db.exercises.get(exerciseId);

        let prog = await db.progression_settings
          .where('[user_id+gym_id+exercise_id]')
          .equals([userId, gymKey, exerciseId])
          .first();

        // Keep manual override events (session_id === null) chronologically
        const existingHist = await db.exercise_progression_history
          .where('[user_id+gym_id+exercise_id]')
          .equals([userId, gymKey, exerciseId])
          .toArray();
        const manualEvents = existingHist.filter((h) => h.session_id === null);

        // Clear session-derived progression history & all PRs for this (gymKey, exerciseId)
        for (const h of existingHist) {
          if (h.session_id !== null) {
            await db.exercise_progression_history.delete(h.id);
          }
        }
        await db.personal_records
          .where('[user_id+gym_id+exercise_id]')
          .equals([userId, gymKey, exerciseId])
          .delete();

        // Build chronological timeline of sessions containing this exercise in scope + manual overrides
        const scopedSessions = allCompletedSessions.filter(
          (s) => isShared || s.gym_id === gymKey
        );
        const scopedSessionMap = new Map(scopedSessions.map((s) => [s.id, s]));

        const matchingCes = (
          await db.completed_exercises
            .where('exercise_id')
            .equals(exerciseId)
            .and((ce) => ce.user_id === userId && ce.status !== 'skipped' && scopedSessionMap.has(ce.session_id))
            .toArray()
        ).sort((a, b) => {
          const sa = scopedSessionMap.get(a.session_id)!;
          const sb = scopedSessionMap.get(b.session_id)!;
          return (
            new Date(sa.completed_at ?? sa.started_at).getTime() -
            new Date(sb.completed_at ?? sb.started_at).getTime()
          );
        });

        type TimelineItem =
          | { kind: 'manual'; at: number; event: ExerciseProgressionHistory }
          | { kind: 'session'; at: number; ce: CompletedExercise; s: WorkoutSession };

        const timeline: TimelineItem[] = [
          ...manualEvents.map((ev) => ({
            kind: 'manual' as const,
            at: new Date(ev.recorded_at).getTime(),
            event: ev,
          })),
          ...matchingCes.map((ce) => {
            const s = scopedSessionMap.get(ce.session_id)!;
            return {
              kind: 'session' as const,
              at: new Date(s.completed_at ?? s.started_at).getTime(),
              ce,
              s,
            };
          }),
        ].sort((a, b) => a.at - b.at);

        // Ensure progression_settings record exists if we have any timeline events
        if (!prog && timeline.length > 0) {
          prog = {
            id: createId(),
            user_id: userId,
            gym_id: gymKey,
            exercise_id: exerciseId,
            enabled: true,
            method: 'all_sets_together',
            min_reps: prefs.default_min_reps,
            max_reps: prefs.default_max_reps,
            weight_increment_kg: prefs.default_weight_increment_kg,
            default_sets: 3,
            starting_weight_kg: null,
            current_target_weight_kg: null,
            current_target_reps: prefs.default_min_reps,
            manual_override: false,
            manual_override_reason: null,
            last_recommendation_reason: null,
            last_calculated_at: null,
            updated_at: ts,
          };
          await db.progression_settings.put(prog);
        }

        const minReps = prog?.min_reps ?? prefs.default_min_reps;
        const maxReps = prog?.max_reps ?? prefs.default_max_reps;
        const weightInc = prog?.weight_increment_kg ?? prefs.default_weight_increment_kg;

        let runningTargetWeight: number | null = null;
        let runningTargetReps: number = minReps;
        let firstStartingWeight: number | null = null;
        let manualOverride = false;
        let manualOverrideReason: string | null = null;
        let lastReason: string | null = null;
        let lastCalculatedAt: string | null = null;

        const rebuiltHistory: ExerciseProgressionHistory[] = [];
        const accumulatedPrs: PersonalRecord[] = [];
        let lastPrevSnapshot: PreviousPerformanceSnapshot | null = null;

        for (const item of timeline) {
          if (item.kind === 'manual') {
            runningTargetWeight = item.event.next_recommended_weight_kg;
            runningTargetReps = item.event.next_recommended_reps;
            if (firstStartingWeight === null) firstStartingWeight = item.event.next_recommended_weight_kg;
            manualOverride = true;
            manualOverrideReason = item.event.reason;
            lastReason = item.event.reason;
            lastCalculatedAt = item.event.recorded_at;
            continue;
          }

          const { ce, s } = item;
          const ceSets = (
            await db.completed_sets.where('completed_exercise_id').equals(ce.id).toArray()
          ).sort((a, b) => a.set_number - b.set_number);
          const workingSets = ceSets.filter((st) => !st.is_warmup);
          const completedWorking = workingSets.filter((st) => st.is_completed && !st.is_skipped && st.reps > 0);
          const skippedWorking = workingSets.filter((st) => st.is_skipped);

          // Refresh previous_summary_snapshot on this session's completed_exercise so later sessions stay exact
          await db.completed_exercises.update(ce.id, {
            previous_summary_snapshot: lastPrevSnapshot,
            updated_at: ts,
          });

          if (completedWorking.length > 0) {
            const prCandidates = detectNewPersonalRecords(accumulatedPrs, [
              {
                gym_id: gymKey,
                exercise_id: exerciseId,
                exercise_name_snapshot: exDef?.name ?? ce.exercise_name_snapshot,
                sets: ceSets,
              },
            ]);
            const recordedAt = s.completed_at ?? s.started_at;
            for (const c of prCandidates) {
              accumulatedPrs.push({
                id: createId(),
                user_id: userId,
                gym_id: gymKey,
                exercise_id: exerciseId,
                session_id: s.id,
                completed_set_id: c.completed_set_id,
                record_type: c.record_type,
                value: c.value,
                weight_kg: c.weight_kg,
                reps: c.reps,
                achieved_at: recordedAt,
              });
            }

            lastPrevSnapshot = {
              session_id: s.id,
              recorded_at: recordedAt,
              sets: workingSets.map((st) => ({
                set_number: st.set_number,
                weight_kg: st.weight_kg,
                reps: st.reps,
                is_completed: st.is_completed,
                is_skipped: st.is_skipped,
              })),
            };
          }

          if (!offlineSuggestionsEnabled || (completedWorking.length === 0 && skippedWorking.length === 0)) {
            continue;
          }

          const tpl = s.template_id ? templatesMap.get(s.template_id) ?? null : null;
          const effectiveGoal = resolveEffectiveTrainingGoal({
            progression: prog,
            template: tpl,
            preferences: prefs,
          });
          const actualRecords: ActualSetRecord[] = workingSets.map((st) => ({
            setNumber: st.set_number,
            weightKg: st.weight_kg,
            reps: st.reps,
            isCompleted: st.is_completed,
            isSkipped: st.is_skipped,
            isWarmup: st.is_warmup,
            effort: st.effort ?? null,
          }));

          const evalResult = evaluateExerciseProgression({
            enabled: prog?.enabled ?? true,
            trainingGoal: effectiveGoal,
            minReps,
            maxReps,
            weightIncrementKg: weightInc,
            prescribedSetsCount: ce.prescribed_sets_count,
            currentTargetWeightKg: runningTargetWeight,
            currentTargetReps: runningTargetReps,
            sets: actualRecords,
            unit: prefs.weight_unit,
          });

          if (firstStartingWeight === null) firstStartingWeight = evalResult.previousTargetWeightKg;
          const recordedAt = s.completed_at ?? s.started_at;
          const exVol = roundWeight(completedWorking.reduce((sum, st) => sum + st.weight_kg * st.reps, 0));
          const currMaxW = completedWorking.length > 0 ? Math.max(...completedWorking.map((st) => st.weight_kg)) : 0;

          rebuiltHistory.push({
            id: createId(),
            user_id: userId,
            gym_id: gymKey,
            exercise_id: exerciseId,
            session_id: s.id,
            completed_exercise_id: ce.id,
            recorded_at: recordedAt,
            prescribed_sets: ce.prescribed_sets_count,
            actual_sets_data: actualRecords,
            previous_target_weight_kg: evalResult.previousTargetWeightKg,
            previous_target_reps: evalResult.previousTargetReps,
            next_recommended_weight_kg: evalResult.nextWeightKg,
            next_recommended_reps: evalResult.nextReps,
            outcome: evalResult.outcome,
            cycle_completed: evalResult.cycleCompleted,
            reason: evalResult.reason,
            total_volume_kg: exVol,
            best_set_weight_kg: roundWeight(currMaxW),
            best_set_reps: completedWorking.length > 0 ? Math.max(...completedWorking.map((st) => st.reps)) : 0,
          });

          runningTargetWeight = evalResult.nextWeightKg;
          runningTargetReps = evalResult.nextReps;
          manualOverride = false;
          manualOverrideReason = null;
          lastReason = evalResult.reason;
          lastCalculatedAt = recordedAt;
        }

        if (rebuiltHistory.length > 0) await db.exercise_progression_history.bulkPut(rebuiltHistory);
        if (accumulatedPrs.length > 0) await db.personal_records.bulkPut(accumulatedPrs);

        if (prog && (offlineSuggestionsEnabled || timeline.length === 0)) {
          if (timeline.length === 0) {
            await db.progression_settings.update(prog.id, {
              starting_weight_kg: null,
              current_target_weight_kg: null,
              current_target_reps: minReps,
              manual_override: false,
              manual_override_reason: null,
              last_recommendation_reason: null,
              last_calculated_at: null,
              updated_at: ts,
            });
          } else {
            await db.progression_settings.update(prog.id, {
              starting_weight_kg: firstStartingWeight,
              current_target_weight_kg: runningTargetWeight,
              current_target_reps: runningTargetReps,
              manual_override: manualOverride,
              manual_override_reason: manualOverrideReason,
              last_recommendation_reason: lastReason,
              last_calculated_at: lastCalculatedAt,
              updated_at: ts,
            });
          }
        }

        // Also update previous_summary_snapshot on any currently active/paused session so live Prev stays fresh
        const activeSessions = await db.workout_sessions
          .where('user_id')
          .equals(userId)
          .and((s) => (s.status === 'active' || s.status === 'paused') && (isShared || s.gym_id === gymKey))
          .toArray();
        for (const activeSess of activeSessions) {
          const activeCes = await db.completed_exercises
            .where('session_id')
            .equals(activeSess.id)
            .and((ce) => ce.exercise_id === exerciseId)
            .toArray();
          for (const ace of activeCes) {
            await db.completed_exercises.update(ace.id, {
              previous_summary_snapshot: lastPrevSnapshot,
              updated_at: ts,
            });
          }
        }
      }
    }
  );

  const updatedSession = (await db.workout_sessions.get(sessionId))!;
  const finalCes = await db.completed_exercises.where('session_id').equals(sessionId).toArray();
  const finalSets = await db.completed_sets.where('session_id').equals(sessionId).toArray();
  return hydrateSession(updatedSession, finalCes, finalSets);
}

// ---------------- COMPLETE WORKOUT (ATOMIC TRANSACTION) ----------------

export async function applyAiSuggestionToActiveExercise(
  userId: string,
  completedExerciseId: string,
  params: { weight_kg: number; reps: number }
): Promise<void> {
  const ce = await db.completed_exercises.get(completedExerciseId);
  if (!ce || ce.user_id !== userId) return;
  const session = await db.workout_sessions.get(ce.session_id);
  if (!session || session.status === 'completed') return;
  const ts = nowIso();
  const nextW = roundWeight(Math.max(0, params.weight_kg));
  const nextR = Math.max(1, Math.floor(params.reps));

  await db.transaction('rw', db.completed_exercises, db.completed_sets, async () => {
    await db.completed_exercises.update(ce.id, {
      target_weight_kg_snapshot: nextW,
      target_reps_snapshot: nextR,
      updated_at: ts,
    });
    const sets = await db.completed_sets.where('completed_exercise_id').equals(ce.id).toArray();
    for (const s of sets) {
      if (!s.is_completed && !s.is_skipped && !s.is_warmup) {
        await db.completed_sets.update(s.id, {
          weight_kg: nextW,
          reps: nextR,
          updated_at: ts,
        });
      }
    }
  });
}

export async function completeWorkoutSession(
  userId: string,
  sessionId: string
): Promise<WorkoutCompletionResult> {
  const session = await db.workout_sessions.get(sessionId);
  if (!session || session.user_id !== userId) throw new Error('Session not found');
  if (session.status === 'completed') throw new Error('Workout is already completed');

  const prefs = await ensureUserPreferences(userId);
  const offlineSuggestionsEnabled = prefs.offline_suggestions_enabled !== false;
  const sessionTemplate = session.template_id ? await db.workout_templates.get(session.template_id) : null;
  const completedAt = nowIso();
  const endMs = new Date(completedAt).getTime();
  const startMs = new Date(session.started_at).getTime();
  const extraPauseMs =
    session.status === 'paused' && session.paused_at
      ? Math.max(0, endMs - new Date(session.paused_at).getTime())
      : 0;
  const durationSeconds = Math.max(
    1,
    Math.floor((endMs - startMs - (session.accumulated_pause_ms || 0) - extraPauseMs) / 1000)
  );

  const ces = (await db.completed_exercises.where('session_id').equals(sessionId).toArray())
    .sort((a, b) => a.order_index - b.order_index);
  const allSessionSets = await db.completed_sets.where('session_id').equals(sessionId).toArray();
  const existingPrs = await db.personal_records.where('user_id').equals(userId).toArray();

  let totalVolumeKg = 0;
  let totalSetsCompleted = 0;
  let totalRepsCompleted = 0;
  let totalActiveExercisesCount = 0;

  const progressionResults: WorkoutCompletionResult['progressionResults'] = [];
  const exerciseComparisons: WorkoutCompletionResult['exerciseComparisons'] = [];
  const historyRows: ExerciseProgressionHistory[] = [];
  const progUpdates: ProgressionSettings[] = [];
  const prCheckItems: Array<{
    gym_id: string;
    exercise_id: string;
    exercise_name_snapshot: string;
    sets: CompletedSet[];
  }> = [];

  for (const ce of ces) {
    const sets = allSessionSets
      .filter((s) => s.completed_exercise_id === ce.id)
      .sort((a, b) => a.set_number - b.set_number);
    const workingSets = sets.filter((s) => !s.is_warmup);
    const completedWorking = workingSets.filter((s) => s.is_completed && !s.is_skipped && s.reps > 0);
    const skippedWorking = workingSets.filter((s) => s.is_skipped);

    const exVol = roundWeight(completedWorking.reduce((sum, s) => sum + s.weight_kg * s.reps, 0));
    const exReps = completedWorking.reduce((sum, s) => sum + s.reps, 0);
    totalVolumeKg += exVol;
    totalSetsCompleted += completedWorking.length;
    totalRepsCompleted += exReps;

    // Previous comparison snapshot
    const prevValid = ce.previous_summary_snapshot?.sets.filter((s) => s.is_completed && !s.is_skipped) ?? [];
    const prevVol = prevValid.length > 0 ? roundWeight(prevValid.reduce((a, b) => a + b.weight_kg * b.reps, 0)) : null;
    const prevReps = prevValid.length > 0 ? prevValid.reduce((a, b) => a + b.reps, 0) : null;
    const prevMaxW = prevValid.length > 0 ? Math.max(...prevValid.map((s) => s.weight_kg)) : null;
    const currMaxW = completedWorking.length > 0 ? Math.max(...completedWorking.map((s) => s.weight_kg)) : 0;

    if (ce.status !== 'skipped' && completedWorking.length > 0) {
      const gymKey = resolveProgressionGymKey(ce.equipment_type_snapshot, session.gym_id);
      totalActiveExercisesCount += 1;
      exerciseComparisons.push({
        exercise_id: ce.exercise_id,
        exercise_name: ce.exercise_name_snapshot,
        previous_volume_kg: prevVol,
        current_volume_kg: exVol,
        rep_delta: prevReps !== null ? exReps - prevReps : null,
        weight_delta_kg: prevMaxW !== null ? roundWeight(currMaxW - prevMaxW) : null,
      });

      prCheckItems.push({
        gym_id: gymKey,
        exercise_id: ce.exercise_id,
        exercise_name_snapshot: ce.exercise_name_snapshot,
        sets,
      });
    }

    // Only evaluate offline progression if enabled AND exercise wasn't skipped AND user interacted with it
    // (completed at least one set OR explicitly skipped at least one set).
    if (!offlineSuggestionsEnabled || ce.status === 'skipped' || (completedWorking.length === 0 && skippedWorking.length === 0)) {
      continue;
    }

    const settings = await getOrCreateProgressionSettings(userId, ce.exercise_id, session.gym_id);
    const effectiveGoal = resolveEffectiveTrainingGoal({
      progression: settings,
      template: sessionTemplate,
      preferences: prefs,
    });
    const actualRecords: ActualSetRecord[] = workingSets.map((s) => ({
      setNumber: s.set_number,
      weightKg: s.weight_kg,
      reps: s.reps,
      isCompleted: s.is_completed,
      isSkipped: s.is_skipped,
      isWarmup: s.is_warmup,
      effort: s.effort ?? null,
    }));

    const rawTargetWeight = settings.current_target_weight_kg ?? ce.target_weight_kg_snapshot;
    const isUnestablishedFirstTime =
      !ce.previous_summary_snapshot &&
      !settings.manual_override &&
      settings.starting_weight_kg === null &&
      (rawTargetWeight === null || rawTargetWeight === 0);
    const evalTargetWeight = isUnestablishedFirstTime ? null : rawTargetWeight;
    const evalTargetReps = settings.current_target_reps ?? ce.target_reps_snapshot ?? settings.min_reps;

    const evalResult = evaluateExerciseProgression({
      enabled: settings.enabled,
      trainingGoal: effectiveGoal,
      minReps: settings.min_reps,
      maxReps: settings.max_reps,
      weightIncrementKg: settings.weight_increment_kg,
      prescribedSetsCount: ce.prescribed_sets_count,
      currentTargetWeightKg: evalTargetWeight,
      currentTargetReps: evalTargetReps,
      sets: actualRecords,
      unit: prefs.weight_unit,
    });

    const updatedSettings: ProgressionSettings = {
      ...settings,
      starting_weight_kg: settings.starting_weight_kg ?? evalResult.previousTargetWeightKg,
      current_target_weight_kg: evalResult.nextWeightKg,
      current_target_reps: evalResult.nextReps,
      manual_override: false,
      manual_override_reason: null,
      last_recommendation_reason: evalResult.reason,
      last_calculated_at: completedAt,
      updated_at: completedAt,
    };
    progUpdates.push(updatedSettings);

    historyRows.push({
      id: createId(),
      user_id: userId,
      gym_id: settings.gym_id,
      exercise_id: ce.exercise_id,
      session_id: sessionId,
      completed_exercise_id: ce.id,
      recorded_at: completedAt,
      prescribed_sets: ce.prescribed_sets_count,
      actual_sets_data: actualRecords,
      previous_target_weight_kg: evalResult.previousTargetWeightKg,
      previous_target_reps: evalResult.previousTargetReps,
      next_recommended_weight_kg: evalResult.nextWeightKg,
      next_recommended_reps: evalResult.nextReps,
      outcome: evalResult.outcome,
      cycle_completed: evalResult.cycleCompleted,
      reason: evalResult.reason,
      total_volume_kg: exVol,
      best_set_weight_kg: completedWorking.length > 0 ? roundWeight(currMaxW) : 0,
      best_set_reps: completedWorking.length > 0 ? Math.max(...completedWorking.map((s) => s.reps)) : 0,
    });

    progressionResults.push({
      exercise_id: ce.exercise_id,
      exercise_name: ce.exercise_name_snapshot,
      outcome: evalResult.outcome,
      previous_target_weight_kg: evalResult.previousTargetWeightKg,
      previous_target_reps: evalResult.previousTargetReps,
      next_weight_kg: evalResult.nextWeightKg,
      next_reps: evalResult.nextReps,
      prescribed_sets: ce.prescribed_sets_count,
      cycle_completed: evalResult.cycleCompleted,
      reason: evalResult.reason,
    });
  }

  // Personal record detection
  const prCandidates = detectNewPersonalRecords(existingPrs, prCheckItems);
  const newPrRows: PersonalRecord[] = prCandidates.map((c) => ({
    id: createId(),
    user_id: userId,
    gym_id: c.gym_id,
    exercise_id: c.exercise_id,
    session_id: sessionId,
    completed_set_id: c.completed_set_id,
    record_type: c.record_type,
    value: c.value,
    weight_kg: c.weight_kg,
    reps: c.reps,
    achieved_at: completedAt,
  }));

  const finalizedSession: WorkoutSession = {
    ...session,
    status: 'completed',
    paused_at: null,
    completed_at: completedAt,
    duration_seconds: durationSeconds,
    total_volume_kg: roundWeight(totalVolumeKg),
    total_sets_completed: totalSetsCompleted,
    total_reps_completed: totalRepsCompleted,
    total_exercises: totalActiveExercisesCount,
    updated_at: completedAt,
  };

  let nextDay: WorkoutDay | null = null;

  await db.transaction(
    'rw',
    [
      db.workout_sessions,
      db.completed_exercises,
      db.progression_settings,
      db.exercise_progression_history,
      db.personal_records,
      db.workout_templates,
      db.workout_days,
      db.user_preferences,
    ],
    async () => {
      await db.workout_sessions.put(finalizedSession);
      for (const ce of ces) {
        const sets = allSessionSets.filter((s) => s.completed_exercise_id === ce.id && !s.is_warmup);
        const anyDone = sets.some((s) => s.is_completed && !s.is_skipped);
        const anySkipped = sets.some((s) => s.is_skipped);
        const finalStatus = ce.status === 'skipped' || (!anyDone && !anySkipped) ? 'skipped' : 'completed';
        await db.completed_exercises.update(ce.id, { status: finalStatus, updated_at: completedAt });
      }
      if (progUpdates.length > 0) await db.progression_settings.bulkPut(progUpdates);
      if (historyRows.length > 0) await db.exercise_progression_history.bulkPut(historyRows);
      if (newPrRows.length > 0) await db.personal_records.bulkPut(newPrRows);

      // Advance training cycle strictly on completed session!
      if (session.template_id && session.workout_day_id) {
        const template = await db.workout_templates.get(session.template_id);
        if (template && template.user_id === userId) {
          const days = await db.workout_days.where('template_id').equals(template.id).toArray();
          const { nextDayId, nextPosition, nextDay: nd } = computeNextCycleCursor(
            days,
            session.workout_day_id,
            template.cycle_position
          );
          nextDay = nd;
          await db.workout_templates.update(template.id, {
            cycle_cursor_day_id: nextDayId,
            cycle_position: nextPosition,
            updated_at: completedAt,
          });
        }
        await db.user_preferences.put({
          ...prefs,
          last_completed_day_id: session.workout_day_id,
          updated_at: completedAt,
        });
      }
    }
  );

  const hydratedFinal = hydrateSession(
    finalizedSession,
    await db.completed_exercises.where('session_id').equals(sessionId).toArray(),
    allSessionSets
  );

  return {
    session: hydratedFinal,
    newPersonalRecords: newPrRows.map((row, idx) => ({
      ...row,
      exercise_name: prCandidates[idx].exercise_name,
    })),
    progressionResults,
    exerciseComparisons,
    nextDay,
  };
}

// ---------------- EXPORT / BACKUP / RESTORE ----------------

export async function exportUserBackup(user: User): Promise<BackupPayload> {
  const bundle = await loadUserBundle(user.id);
  const customExercises = bundle.exercises.filter((e) => e.is_custom && e.user_id === user.id);

  return {
    schema_version: 2,
    exported_at: nowIso(),
    app: 'SMART GYM',
    user: {
      id: user.id,
      email: user.email,
      display_name: user.display_name,
    },
    preferences: bundle.preferences,
    gyms: bundle.gyms,
    workout_templates: bundle.templates,
    workout_days: bundle.days,
    custom_exercises: customExercises,
    workout_exercises: bundle.workoutExercises,
    progression_settings: bundle.progressionSettings,
    workout_sessions: bundle.sessions,
    completed_exercises: bundle.completedExercises,
    completed_sets: bundle.completedSets,
    exercise_progression_history: bundle.progressionHistory,
    personal_records: bundle.personalRecords,
  };
}

export async function exportWorkoutHistoryCsv(userId: string): Promise<string> {
  const bundle = await loadUserBundle(userId);
  const sessionMap = new Map(bundle.sessions.map((s) => [s.id, s]));
  const ceMap = new Map(bundle.completedExercises.map((ce) => [ce.id, ce]));

  const rows: string[] = [
    ['Date', 'Gym', 'Split', 'Block', 'Exercise', 'Swapped From', 'Muscle Group', 'Equipment', 'Set #', 'Weight (kg)', 'Reps', 'Completed', 'Skipped', 'Warmup', 'Volume (kg)'].join(','),
  ];

  const escapeCsv = (val: string | number | boolean): string => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  for (const s of bundle.completedSets) {
    const sess = sessionMap.get(s.session_id);
    const ce = ceMap.get(s.completed_exercise_id);
    if (!sess || sess.status !== 'completed' || !ce) continue;
    const vol = s.is_completed && !s.is_skipped && !s.is_warmup ? roundWeight(s.weight_kg * s.reps) : 0;
    rows.push(
      [
        sess.completed_at ?? sess.started_at,
        sess.gym_name_snapshot || 'Main Gym',
        sess.template_name_snapshot,
        sess.workout_day_name_snapshot,
        ce.exercise_name_snapshot,
        ce.replaced_exercise_name_snapshot ?? '',
        ce.primary_muscle_group_snapshot,
        ce.equipment_type_snapshot,
        s.set_number,
        s.weight_kg,
        s.reps,
        s.is_completed,
        s.is_skipped,
        s.is_warmup,
        vol,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  return rows.join('\n');
}

export async function exportUserSpreadsheet(user: User): Promise<{
  base64: string;
  sheetNames: string[];
  filename: string;
}> {
  const [bundle, XLSX] = await Promise.all([loadUserBundle(user.id), import('xlsx')]);

  const wb = XLSX.utils.book_new();
  const unit = bundle.preferences.weight_unit;
  const exMap = new Map(bundle.exercises.map((e) => [e.id, e]));
  const gymMap = new Map(bundle.gyms.map((g) => [g.id, g.name]));
  const gymLabel = (gymId: string | null | undefined) =>
    !gymId || gymId === SHARED_GYM_ID ? 'Shared (All Gyms)' : gymMap.get(gymId) ?? 'Main Gym';
  const sessionMap = new Map(bundle.sessions.map((s) => [s.id, s]));
  const ceMap = new Map(bundle.completedExercises.map((ce) => [ce.id, ce]));

  const appendSheet = (name: string, rows: Array<Record<string, string | number | boolean>>) => {
    const safeRows = rows.length > 0 ? rows : [{ Info: 'No records yet' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    const keys = Object.keys(safeRows[0]);
    ws['!cols'] = keys.map((k) => {
      const maxVal = safeRows.reduce((max, row) => Math.max(max, String(row[k] ?? '').length), k.length);
      return { wch: Math.min(48, Math.max(12, maxVal + 2)) };
    });
    XLSX.utils.book_append_sheet(wb, ws, name);
  };

  const completedWorkouts = bundle.sessions.filter((s) => s.status === 'completed' && s.workout_type === 'workout');
  const completedRests = bundle.sessions.filter((s) => s.status === 'completed' && s.workout_type === 'rest');
  const totalVolKg = roundWeight(completedWorkouts.reduce((acc, s) => acc + s.total_volume_kg, 0));

  // 1. Summary
  appendSheet('Summary', [
    { Field: 'App', Value: 'SMART GYM' },
    { Field: 'Exported At', Value: nowIso() },
    { Field: 'Profile Name', Value: user.display_name },
    { Field: 'Email', Value: user.email },
    { Field: 'Preferred Weight Unit', Value: unit },
    { Field: 'Default Rep Range', Value: `${bundle.preferences.default_min_reps} - ${bundle.preferences.default_max_reps}` },
    { Field: 'Default Weight Increment (kg)', Value: bundle.preferences.default_weight_increment_kg },
    { Field: 'Default Rest Timer (sec)', Value: bundle.preferences.default_rest_seconds },
    { Field: 'Total Workout Splits', Value: bundle.templates.length },
    { Field: 'Total Gyms', Value: bundle.gyms.length },
    { Field: 'Total Completed Workouts', Value: completedWorkouts.length },
    { Field: 'Total Logged Rest Days', Value: completedRests.length },
    { Field: 'Total Completed Sets', Value: completedWorkouts.reduce((acc, s) => acc + s.total_sets_completed, 0) },
    { Field: 'Total Completed Reps', Value: completedWorkouts.reduce((acc, s) => acc + s.total_reps_completed, 0) },
    { Field: 'Total Volume (kg)', Value: totalVolKg },
    { Field: 'Total Volume (lbs)', Value: Math.round(totalVolKg * KG_TO_LBS) },
    { Field: 'Total Personal Records', Value: bundle.personalRecords.length },
    { Field: 'Custom Exercises', Value: bundle.exercises.filter((e) => e.is_custom).length },
  ]);

  // 1b. Gyms
  appendSheet(
    'Gyms',
    bundle.gyms.map((g) => ({
      Name: g.name,
      Default: g.is_default ? 'Yes' : 'No',
      Notes: g.notes,
      Created_At: g.created_at,
    }))
  );

  // 2. Workouts
  appendSheet(
    'Workouts',
    bundle.sessions
      .filter((s) => s.status === 'completed')
      .map((s) => ({
        Date: s.completed_at ?? s.started_at,
        Gym: s.gym_name_snapshot || gymLabel(s.gym_id),
        Split: s.template_name_snapshot,
        Block: s.workout_day_name_snapshot,
        Type: s.workout_type,
        Duration_Min: Math.round((s.duration_seconds / 60) * 10) / 10,
        Exercises: s.total_exercises,
        Completed_Sets: s.total_sets_completed,
        Completed_Reps: s.total_reps_completed,
        Volume_kg: roundWeight(s.total_volume_kg),
        Volume_lbs: Math.round(s.total_volume_kg * KG_TO_LBS),
        Notes: s.notes,
      }))
  );

  // 3. Sets Log
  appendSheet(
    'Sets Log',
    bundle.completedSets
      .filter((s) => sessionMap.get(s.session_id)?.status === 'completed')
      .sort((a, b) => {
        const sa = sessionMap.get(a.session_id);
        const sb = sessionMap.get(b.session_id);
        const dateCmp = (sb?.completed_at ?? sb?.started_at ?? '').localeCompare(sa?.completed_at ?? sa?.started_at ?? '');
        if (dateCmp !== 0) return dateCmp;
        const ceCmp = a.completed_exercise_id.localeCompare(b.completed_exercise_id);
        return ceCmp !== 0 ? ceCmp : a.set_number - b.set_number;
      })
      .map((s) => {
        const sess = sessionMap.get(s.session_id)!;
        const ce = ceMap.get(s.completed_exercise_id);
        const volKg = s.is_completed && !s.is_skipped && !s.is_warmup ? roundWeight(s.weight_kg * s.reps) : 0;
        return {
          Date: sess.completed_at ?? sess.started_at,
          Gym: sess.gym_name_snapshot || gymLabel(sess.gym_id),
          Split: sess.template_name_snapshot,
          Block: sess.workout_day_name_snapshot,
          Exercise: ce?.exercise_name_snapshot ?? exMap.get(s.exercise_id)?.name ?? s.exercise_id,
          Swapped_From: ce?.replaced_exercise_name_snapshot ?? '',
          Muscle_Group: ce?.primary_muscle_group_snapshot ?? exMap.get(s.exercise_id)?.primary_muscle_group ?? '',
          Equipment: ce?.equipment_type_snapshot ?? exMap.get(s.exercise_id)?.equipment_type ?? '',
          Set_Number: s.set_number,
          Weight_kg: roundWeight(s.weight_kg),
          Weight_lbs: Math.round(s.weight_kg * KG_TO_LBS * 10) / 10,
          Reps: s.reps,
          Completed: s.is_completed ? 'Yes' : 'No',
          Skipped: s.is_skipped ? 'Yes' : 'No',
          Warmup: s.is_warmup ? 'Yes' : 'No',
          Volume_kg: volKg,
          Notes: s.notes,
        };
      })
  );

  // 4. Progression Rules
  appendSheet(
    'Progression Rules',
    bundle.progressionSettings.map((p) => {
      const ex = exMap.get(p.exercise_id);
      return {
        Gym_Scope: gymLabel(p.gym_id),
        Exercise: ex?.name ?? p.exercise_id,
        Muscle_Group: ex?.primary_muscle_group ?? '',
        Auto_Progression: p.enabled ? 'Enabled' : 'Disabled',
        Min_Reps: p.min_reps,
        Max_Reps: p.max_reps,
        Increment_kg: p.weight_increment_kg,
        Default_Sets: p.default_sets,
        Starting_Weight_kg: p.starting_weight_kg ?? '',
        Current_Target_Weight_kg: p.current_target_weight_kg ?? '',
        Current_Target_Reps: p.current_target_reps,
        Manual_Override: p.manual_override ? 'Yes' : 'No',
        Last_Reason: p.last_recommendation_reason ?? '',
        Last_Updated: p.updated_at,
      };
    })
  );

  // 5. Progression History
  appendSheet(
    'Progression History',
    bundle.progressionHistory.map((h) => ({
      Recorded_At: h.recorded_at,
      Gym_Scope: gymLabel(h.gym_id),
      Exercise: exMap.get(h.exercise_id)?.name ?? h.exercise_id,
      Outcome: h.outcome,
      Cycle_Completed: h.cycle_completed ? 'Yes' : 'No',
      Prescribed_Sets: h.prescribed_sets,
      Prev_Target_Weight_kg: h.previous_target_weight_kg ?? '',
      Prev_Target_Reps: h.previous_target_reps ?? '',
      Next_Weight_kg: h.next_recommended_weight_kg,
      Next_Reps: h.next_recommended_reps,
      Best_Weight_kg: h.best_set_weight_kg,
      Best_Reps: h.best_set_reps,
      Total_Volume_kg: roundWeight(h.total_volume_kg),
      Reason: h.reason,
    }))
  );

  // 6. Personal Records
  appendSheet(
    'Personal Records',
    bundle.personalRecords.map((pr) => ({
      Achieved_At: pr.achieved_at,
      Gym_Scope: gymLabel(pr.gym_id),
      Exercise: exMap.get(pr.exercise_id)?.name ?? pr.exercise_id,
      Record_Type: pr.record_type,
      Value: roundWeight(pr.value),
      Weight_kg: pr.weight_kg ?? '',
      Reps: pr.reps ?? '',
    }))
  );

  // 7. Splits & Blocks
  const splitRows: Array<Record<string, string | number | boolean>> = [];
  for (const t of bundle.templates) {
    const tDays = bundle.days.filter((d) => d.template_id === t.id).sort((a, b) => a.order_index - b.order_index);
    if (tDays.length === 0) {
      splitRows.push({
        Split: t.name,
        Active: t.is_active ? 'Yes' : 'No',
        Description: t.description,
        Block_Order: '',
        Block: '',
        Block_Type: '',
        Exercise_Order: '',
        Exercise: '',
        Target_Sets: '',
        Rest_Sec: '',
        Notes: '',
      });
      continue;
    }
    for (const d of tDays) {
      const dEx = bundle.workoutExercises.filter((we) => we.workout_day_id === d.id).sort((a, b) => a.order_index - b.order_index);
      if (dEx.length === 0) {
        splitRows.push({
          Split: t.name,
          Active: t.is_active ? 'Yes' : 'No',
          Description: t.description,
          Block_Order: d.order_index + 1,
          Block: d.name,
          Block_Type: d.day_type,
          Exercise_Order: '',
          Exercise: '',
          Target_Sets: '',
          Rest_Sec: '',
          Notes: d.notes,
        });
      } else {
        for (const we of dEx) {
          splitRows.push({
            Split: t.name,
            Active: t.is_active ? 'Yes' : 'No',
            Description: t.description,
            Block_Order: d.order_index + 1,
            Block: d.name,
            Block_Type: d.day_type,
            Exercise_Order: we.order_index + 1,
            Exercise: exMap.get(we.exercise_id)?.name ?? we.exercise_id,
            Target_Sets: we.target_sets,
            Rest_Sec: we.rest_seconds ?? '',
            Notes: we.notes,
          });
        }
      }
    }
  }
  appendSheet('Splits & Blocks', splitRows);

  // 8. Custom Exercises
  appendSheet(
    'Custom Exercises',
    bundle.exercises
      .filter((e) => e.is_custom)
      .map((e) => ({
        Name: e.name,
        Primary_Muscle: e.primary_muscle_group,
        Secondary_Muscles: e.secondary_muscle_groups.join(', '),
        Equipment: e.equipment_type,
        Description: e.description,
        Instructions: e.instructions,
        Created_At: e.created_at,
      }))
  );

  const base64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' }) as string;
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    base64,
    sheetNames: wb.SheetNames,
    filename: `smart-gym-data-${stamp}.xlsx`,
  };
}

export async function restoreUserBackup(userId: string, rawJson: string): Promise<{ sessionsRestored: number; templatesRestored: number }> {
  const parsed = JSON.parse(rawJson);
  const validated = backupPayloadSchema.parse(parsed);
  await ensureSeedExercises();

  const rewriteOwner = <T extends { user_id?: string | null }>(rows: T[]): T[] =>
    rows.map((r) => ({ ...r, user_id: userId }));

  // Build equipment lookup for backward-compatible v1 -> v2 restore
  const allBuiltInAndCustom = [
    ...(await db.exercises.filter((e) => !e.is_custom).toArray()),
    ...validated.custom_exercises,
  ];
  const eqByExId = new Map<string, string>(
    allBuiltInAndCustom.map((e: Exercise) => [e.id, e.equipment_type])
  );

  const ts = nowIso();
  const backupGyms: Gym[] =
    validated.gyms && validated.gyms.length > 0
      ? rewriteOwner(validated.gyms)
      : [
          {
            id: createId(),
            user_id: userId,
            name: 'Main Gym',
            is_default: true,
            notes: '',
            created_at: ts,
            updated_at: ts,
          },
        ];
  const defaultGym = backupGyms.find((g) => g.is_default) ?? backupGyms[0];

  await db.transaction(
    'rw',
    [
      db.user_preferences,
      db.gyms,
      db.workout_templates,
      db.workout_days,
      db.exercises,
      db.workout_exercises,
      db.progression_settings,
      db.workout_sessions,
      db.completed_exercises,
      db.completed_sets,
      db.exercise_progression_history,
      db.personal_records,
    ],
    async () => {
      // Clear current user's domain data cleanly (preserving other accounts & built-in exercises)
      await db.personal_records.where('user_id').equals(userId).delete();
      await db.exercise_progression_history.where('user_id').equals(userId).delete();
      await db.completed_sets.where('user_id').equals(userId).delete();
      await db.completed_exercises.where('user_id').equals(userId).delete();
      await db.workout_sessions.where('user_id').equals(userId).delete();
      await db.progression_settings.where('user_id').equals(userId).delete();
      await db.workout_exercises.where('user_id').equals(userId).delete();
      await db.workout_days.where('user_id').equals(userId).delete();
      await db.workout_templates.where('user_id').equals(userId).delete();
      await db.gyms.where('user_id').equals(userId).delete();
      await db.exercises.where('user_id').equals(userId).and((e) => e.is_custom).delete();

      await db.gyms.bulkPut(backupGyms);

      if (validated.custom_exercises.length > 0) {
        await db.exercises.bulkPut(rewriteOwner(validated.custom_exercises));
      }
      if (validated.workout_templates.length > 0) {
        await db.workout_templates.bulkPut(rewriteOwner(validated.workout_templates));
      }
      if (validated.workout_days.length > 0) {
        await db.workout_days.bulkPut(rewriteOwner(validated.workout_days));
      }
      if (validated.workout_exercises.length > 0) {
        await db.workout_exercises.bulkPut(rewriteOwner(validated.workout_exercises));
      }
      if (validated.progression_settings.length > 0) {
        await db.progression_settings.bulkPut(
          rewriteOwner(validated.progression_settings).map((ps: ProgressionSettings) => ({
            ...ps,
            gym_id: ps.gym_id ?? resolveProgressionGymKey(eqByExId.get(ps.exercise_id), defaultGym.id),
          }))
        );
      }
      if (validated.workout_sessions.length > 0) {
        await db.workout_sessions.bulkPut(
          rewriteOwner(validated.workout_sessions).map((s: WorkoutSession) => ({
            ...s,
            gym_id: s.gym_id ?? defaultGym.id,
            gym_name_snapshot: s.gym_name_snapshot ?? defaultGym.name,
          }))
        );
      }
      if (validated.completed_exercises.length > 0) {
        await db.completed_exercises.bulkPut(rewriteOwner(validated.completed_exercises));
      }
      if (validated.completed_sets.length > 0) {
        await db.completed_sets.bulkPut(rewriteOwner(validated.completed_sets));
      }
      if (validated.exercise_progression_history.length > 0) {
        await db.exercise_progression_history.bulkPut(
          rewriteOwner(validated.exercise_progression_history).map((h: ExerciseProgressionHistory) => ({
            ...h,
            gym_id: h.gym_id ?? resolveProgressionGymKey(eqByExId.get(h.exercise_id), defaultGym.id),
          }))
        );
      }
      if (validated.personal_records.length > 0) {
        await db.personal_records.bulkPut(
          rewriteOwner(validated.personal_records).map((pr: PersonalRecord) => ({
            ...pr,
            gym_id: pr.gym_id ?? resolveProgressionGymKey(eqByExId.get(pr.exercise_id), defaultGym.id),
          }))
        );
      }
      if (validated.preferences) {
        const existingPref = await db.user_preferences.where('user_id').equals(userId).first();
        await db.user_preferences.put({
          ...validated.preferences,
          id: existingPref?.id ?? createId(),
          user_id: userId,
          active_gym_id: validated.preferences.active_gym_id ?? defaultGym.id,
          updated_at: ts,
        });
      }
    }
  );

  return {
    sessionsRestored: validated.workout_sessions.length,
    templatesRestored: validated.workout_templates.length,
  };
}

// ---------------- SUPABASE CLOUD SYNC ADAPTER ----------------

export async function pushBackupToSupabase(user: User): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.');
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) throw new Error('Sign in with your Supabase account before syncing.');

  const uid = authData.user.id;
  const bundle = await loadUserBundle(user.id);
  const stamp = <T extends { user_id?: string | null }>(items: T[]) =>
    items.map((item) => ({ ...item, user_id: uid }));

  const customEx = bundle.exercises.filter((e) => e.is_custom && e.user_id === user.id);

  // Upsert in FK dependency order
  await supabase.from('user_preferences').upsert({ ...bundle.preferences, user_id: uid }, { onConflict: 'user_id' });
  if (bundle.gyms.length) await supabase.from('gyms').upsert(stamp(bundle.gyms));
  if (customEx.length) await supabase.from('exercises').upsert(stamp(customEx));
  if (bundle.templates.length) await supabase.from('workout_templates').upsert(stamp(bundle.templates));
  if (bundle.days.length) await supabase.from('workout_days').upsert(stamp(bundle.days));
  if (bundle.workoutExercises.length) await supabase.from('workout_exercises').upsert(stamp(bundle.workoutExercises));
  if (bundle.progressionSettings.length) {
    await supabase.from('progression_settings').upsert(stamp(bundle.progressionSettings), { onConflict: 'user_id,gym_id,exercise_id' });
  }
  if (bundle.sessions.length) await supabase.from('workout_sessions').upsert(stamp(bundle.sessions));
  if (bundle.completedExercises.length) await supabase.from('completed_exercises').upsert(stamp(bundle.completedExercises));
  if (bundle.completedSets.length) await supabase.from('completed_sets').upsert(stamp(bundle.completedSets));
  if (bundle.progressionHistory.length) await supabase.from('exercise_progression_history').upsert(stamp(bundle.progressionHistory));
  if (bundle.personalRecords.length) await supabase.from('personal_records').upsert(stamp(bundle.personalRecords));
}

export async function pullBackupFromSupabase(localUserId: string): Promise<{ sessionsPulled: number }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) throw new Error('Sign in with your Supabase account before pulling cloud data.');

  const uid = authData.user.id;
  const [
    prefsRes,
    gymsRes,
    templatesRes,
    daysRes,
    customExRes,
    weRes,
    progRes,
    sessionsRes,
    ceRes,
    setsRes,
    histRes,
    prRes,
  ] = await Promise.all([
    supabase.from('user_preferences').select('*').eq('user_id', uid).maybeSingle(),
    supabase.from('gyms').select('*').eq('user_id', uid),
    supabase.from('workout_templates').select('*').eq('user_id', uid),
    supabase.from('workout_days').select('*').eq('user_id', uid),
    supabase.from('exercises').select('*').eq('user_id', uid).eq('is_custom', true),
    supabase.from('workout_exercises').select('*').eq('user_id', uid),
    supabase.from('progression_settings').select('*').eq('user_id', uid),
    supabase.from('workout_sessions').select('*').eq('user_id', uid),
    supabase.from('completed_exercises').select('*').eq('user_id', uid),
    supabase.from('completed_sets').select('*').eq('user_id', uid),
    supabase.from('exercise_progression_history').select('*').eq('user_id', uid),
    supabase.from('personal_records').select('*').eq('user_id', uid),
  ]);

  const payload: BackupPayload = {
    schema_version: 2,
    exported_at: nowIso(),
    app: 'SMART GYM',
    user: { id: localUserId, email: authData.user.email ?? '', display_name: '' },
    preferences: prefsRes.data ?? null,
    gyms: gymsRes.data ?? [],
    workout_templates: templatesRes.data ?? [],
    workout_days: daysRes.data ?? [],
    custom_exercises: customExRes.data ?? [],
    workout_exercises: weRes.data ?? [],
    progression_settings: progRes.data ?? [],
    workout_sessions: sessionsRes.data ?? [],
    completed_exercises: ceRes.data ?? [],
    completed_sets: setsRes.data ?? [],
    exercise_progression_history: histRes.data ?? [],
    personal_records: prRes.data ?? [],
  };

  await restoreUserBackup(localUserId, JSON.stringify(payload));
  return { sessionsPulled: payload.workout_sessions.length };
}
