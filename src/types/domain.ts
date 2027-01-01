export type WeightUnit = 'kg' | 'lbs';
export type ThemeMode = 'dark' | 'light' | 'system';
export type WorkoutDayType = 'workout' | 'rest';
export type SessionStatus = 'active' | 'paused' | 'completed' | 'cancelled';
export type CompletedExerciseStatus = 'pending' | 'in_progress' | 'completed' | 'skipped';
export type ProgressionMethod = 'all_sets_together';
export type TrainingGoal =
  | 'hypertrophy'
  | 'strength'
  | 'endurance'
  | 'plyo'
  | 'power'
  | 'maintenance'
  | 'custom';
export type SetEffort = 'easy' | 'good' | 'hard' | 'max';
export type AiProvider = 'gemini' | 'openai' | 'custom_proxy';
export type ReferenceSex = 'male' | 'female' | 'unisex';

export interface BodyweightEntry {
  id: string;
  weight_kg: number;
  recorded_at: string;
  notes?: string;
}
export type ProgressionOutcome =
  | 'rep_increase'
  | 'weight_increase'
  | 'hold'
  | 'manual_override'
  | 'initial'
  | 'disabled';
export type PersonalRecordType = 'max_weight' | 'max_reps' | 'estimated_1rm' | 'max_volume';
export type PerformanceStatus = 'improving' | 'maintaining' | 'declining' | 'new_pr' | 'insufficient_data';

export const MUSCLE_GROUPS = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Forearms',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Abs and Core',
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EQUIPMENT_TYPES = [
  'Barbell',
  'Dumbbell',
  'Cable',
  'Machine',
  'Smith Machine',
  'Bodyweight',
  'Kettlebell',
  'EZ Bar',
  'Resistance Band',
  'Pull-Up Bar',
  'Bench',
  'Other',
] as const;

export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export interface User {
  id: string;
  email: string;
  display_name: string;
  password_hash: string | null;
  salt: string | null;
  is_guest: boolean;
  auth_provider: 'local' | 'supabase';
  created_at: string;
  updated_at: string;
}

export interface Gym {
  id: string;
  user_id: string;
  name: string;
  is_default: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface UserPreferences {
  id: string;
  user_id: string;
  weight_unit: WeightUnit;
  default_min_reps: number;
  default_max_reps: number;
  default_weight_increment_kg: number;
  default_rest_seconds: number;
  auto_start_rest_timer: boolean;
  sound_enabled: boolean;
  vibration_enabled: boolean;
  theme: ThemeMode;
  active_template_id: string | null;
  active_gym_id: string | null;
  last_completed_day_id: string | null;
  default_training_goal?: TrainingGoal;
  offline_suggestions_enabled?: boolean;
  ai_coach_enabled?: boolean;
  ai_provider?: AiProvider;
  ai_model?: string;
  ai_proxy_url?: string;
  /** Default rest weekdays: 0=Sun, 1=Mon, ..., 6=Sat (e.g., [6, 0] for Sat & Sun) */
  default_rest_weekdays?: number[];
  /** Strength Rank & Bodyweight Tracker */
  ranks_enabled?: boolean;
  bodyweight_sex?: ReferenceSex;
  bodyweight_kg?: number | null;
  bodyweight_log?: BodyweightEntry[];
  /** In-app GitHub Releases update checker */
  auto_check_updates?: boolean;
  skipped_update_version?: string | null;
  updated_at: string;
}

export interface WorkoutTemplate {
  id: string;
  user_id: string;
  name: string;
  description: string;
  training_goal?: TrainingGoal | null;
  is_active: boolean;
  cycle_cursor_day_id: string | null;
  cycle_position: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkoutDay {
  id: string;
  user_id: string;
  template_id: string;
  name: string;
  day_type: WorkoutDayType;
  order_index: number;
  color_accent: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Exercise {
  id: string;
  user_id: string | null;
  name: string;
  primary_muscle_group: MuscleGroup;
  secondary_muscle_groups: MuscleGroup[];
  equipment_type: EquipmentType;
  description: string;
  instructions: string;
  image_url: string | null;
  is_custom: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkoutExercise {
  id: string;
  user_id: string;
  template_id: string;
  workout_day_id: string;
  exercise_id: string;
  order_index: number;
  target_sets: number;
  rest_seconds: number | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ProgressionSettings {
  id: string;
  user_id: string;
  gym_id: string;
  exercise_id: string;
  enabled: boolean;
  method: ProgressionMethod;
  training_goal?: TrainingGoal | null;
  min_reps: number;
  max_reps: number;
  weight_increment_kg: number;
  default_sets: number;
  starting_weight_kg: number | null;
  current_target_weight_kg: number | null;
  current_target_reps: number;
  manual_override: boolean;
  manual_override_reason: string | null;
  last_recommendation_reason: string | null;
  last_calculated_at: string | null;
  updated_at: string;
}

export interface WorkoutSession {
  id: string;
  user_id: string;
  gym_id: string | null;
  gym_name_snapshot: string;
  template_id: string | null;
  template_name_snapshot: string;
  workout_day_id: string | null;
  workout_day_name_snapshot: string;
  workout_type: WorkoutDayType;
  status: SessionStatus;
  started_at: string;
  paused_at: string | null;
  accumulated_pause_ms: number;
  completed_at: string | null;
  duration_seconds: number;
  total_volume_kg: number;
  total_sets_completed: number;
  total_reps_completed: number;
  total_exercises: number;
  notes: string;
  updated_at: string;
}

export interface PreviousPerformanceSnapshot {
  session_id: string;
  recorded_at: string;
  sets: Array<{
    set_number: number;
    weight_kg: number;
    reps: number;
    is_completed: boolean;
    is_skipped: boolean;
  }>;
}

export interface CompletedExercise {
  id: string;
  user_id: string;
  session_id: string;
  exercise_id: string;
  exercise_name_snapshot: string;
  primary_muscle_group_snapshot: MuscleGroup;
  equipment_type_snapshot: EquipmentType;
  replaced_exercise_id_snapshot?: string | null;
  replaced_exercise_name_snapshot?: string | null;
  order_index: number;
  prescribed_sets_count: number;
  target_weight_kg_snapshot: number | null;
  target_reps_snapshot: number | null;
  previous_summary_snapshot: PreviousPerformanceSnapshot | null;
  status: CompletedExerciseStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface CompletedSet {
  id: string;
  user_id: string;
  session_id: string;
  completed_exercise_id: string;
  exercise_id: string;
  set_number: number;
  weight_kg: number;
  reps: number;
  is_completed: boolean;
  is_skipped: boolean;
  is_warmup: boolean;
  effort?: SetEffort | null;
  completed_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ActualSetRecord {
  setNumber: number;
  weightKg: number;
  reps: number;
  isCompleted: boolean;
  isSkipped: boolean;
  isWarmup?: boolean;
  effort?: SetEffort | null;
}

export interface ExerciseProgressionHistory {
  id: string;
  user_id: string;
  gym_id: string;
  exercise_id: string;
  session_id: string | null;
  completed_exercise_id: string | null;
  recorded_at: string;
  prescribed_sets: number;
  actual_sets_data: ActualSetRecord[];
  previous_target_weight_kg: number | null;
  previous_target_reps: number | null;
  next_recommended_weight_kg: number;
  next_recommended_reps: number;
  outcome: ProgressionOutcome;
  cycle_completed: boolean;
  reason: string;
  total_volume_kg: number;
  best_set_weight_kg: number;
  best_set_reps: number;
}

export interface PersonalRecord {
  id: string;
  user_id: string;
  gym_id: string;
  exercise_id: string;
  session_id: string;
  completed_set_id: string | null;
  record_type: PersonalRecordType;
  value: number;
  weight_kg: number | null;
  reps: number | null;
  achieved_at: string;
}

export interface HydratedWorkoutSession extends WorkoutSession {
  exercises: Array<
    CompletedExercise & {
      sets: CompletedSet[];
    }
  >;
}

export interface WorkoutCompletionResult {
  session: HydratedWorkoutSession;
  newPersonalRecords: Array<PersonalRecord & { exercise_name: string }>;
  progressionResults: Array<{
    exercise_id: string;
    exercise_name: string;
    outcome: ProgressionOutcome;
    previous_target_weight_kg: number | null;
    previous_target_reps: number | null;
    next_weight_kg: number;
    next_reps: number;
    prescribed_sets: number;
    cycle_completed: boolean;
    reason: string;
  }>;
  exerciseComparisons: Array<{
    exercise_id: string;
    exercise_name: string;
    previous_volume_kg: number | null;
    current_volume_kg: number;
    rep_delta: number | null;
    weight_delta_kg: number | null;
  }>;
  nextDay: WorkoutDay | null;
}

export interface SmartInsight {
  id: string;
  type: 'improvement' | 'pr' | 'volume' | 'plateau' | 'consistency' | 'decline' | 'maintaining';
  title: string;
  message: string;
  exerciseId?: string;
  metric?: string;
}

export interface ExerciseAnalyticsSummary {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: MuscleGroup;
  sessionCount: number;
  status: PerformanceStatus;
  latestWeightKg: number;
  firstWeightKg: number;
  latestVolumeKg: number;
  bestWeightKg: number;
  bestReps: number;
  bestEstimated1RmKg: number;
  totalVolumeKg: number;
  weightDeltaKg: number;
  repsDeltaLast: number;
  points: Array<{
    date: string;
    label: string;
    sessionId: string;
    maxWeightKg: number;
    workingWeightKg: number;
    totalReps: number;
    avgReps: number;
    volumeKg: number;
    estimated1RmKg: number;
    setsDisplay: string;
  }>;
}

export interface BackupPayload {
  schema_version: number;
  exported_at: string;
  app: 'SMART GYM';
  user: Pick<User, 'id' | 'email' | 'display_name'>;
  preferences: UserPreferences | null;
  gyms?: Gym[];
  workout_templates: WorkoutTemplate[];
  workout_days: WorkoutDay[];
  custom_exercises: Exercise[];
  workout_exercises: WorkoutExercise[];
  progression_settings: ProgressionSettings[];
  workout_sessions: WorkoutSession[];
  completed_exercises: CompletedExercise[];
  completed_sets: CompletedSet[];
  exercise_progression_history: ExerciseProgressionHistory[];
  personal_records: PersonalRecord[];
}

export type AppRoute =
  | 'home'
  | 'workouts'
  | 'library'
  | 'history'
  | 'analytics'
  | 'profile'
  | 'active-workout'
  | 'exercise-detail';
