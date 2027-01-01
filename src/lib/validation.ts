import { z } from 'zod';
import { EQUIPMENT_TYPES, MUSCLE_GROUPS } from '../types/domain';

export const signUpSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters').max(50),
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

export const signInSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const TRAINING_GOALS = [
  'hypertrophy',
  'strength',
  'endurance',
  'plyo',
  'power',
  'maintenance',
  'custom',
] as const;

export const templateSchema = z.object({
  name: z.string().trim().min(1, 'Split name is required').max(60),
  description: z.string().trim().max(240).optional().default(''),
  training_goal: z.enum(TRAINING_GOALS).nullable().optional(),
});

export const workoutDaySchema = z.object({
  name: z.string().trim().min(1, 'Block name is required').max(50),
  day_type: z.enum(['workout', 'rest']),
  notes: z.string().trim().max(300).optional().default(''),
});

export const customExerciseSchema = z.object({
  name: z.string().trim().min(2, 'Exercise name is required').max(80),
  primary_muscle_group: z.enum(MUSCLE_GROUPS),
  secondary_muscle_groups: z.array(z.enum(MUSCLE_GROUPS)).default([]),
  equipment_type: z.enum(EQUIPMENT_TYPES),
  description: z.string().trim().max(500).default(''),
  instructions: z.string().trim().max(1000).default(''),
  image_url: z.string().trim().url('Must be a valid URL').or(z.literal('')).optional().default(''),
});

export const progressionSettingsSchema = z
  .object({
    enabled: z.boolean(),
    training_goal: z.enum(TRAINING_GOALS).nullable().optional(),
    min_reps: z.coerce.number().int().min(1).max(100),
    max_reps: z.coerce.number().int().min(1).max(100),
    weight_increment_kg: z.coerce.number().positive('Increment must be greater than 0').max(100),
    default_sets: z.coerce.number().int().min(1).max(20),
    starting_weight_kg: z.coerce.number().min(0).max(2000).nullable().optional(),
  })
  .refine((data) => data.max_reps >= data.min_reps, {
    message: 'Maximum reps must be greater than or equal to minimum reps',
    path: ['max_reps'],
  });

export const manualOverrideSchema = z.object({
  weight_kg: z.coerce.number().min(0, 'Weight cannot be negative').max(2000),
  reps: z.coerce.number().int().min(1, 'Reps must be at least 1').max(200),
  reason: z.string().trim().max(200).optional().default('Manual target override'),
});

export const preferencesSchema = z
  .object({
    weight_unit: z.enum(['kg', 'lbs']),
    default_min_reps: z.coerce.number().int().min(1).max(100),
    default_max_reps: z.coerce.number().int().min(1).max(100),
    default_weight_increment_kg: z.coerce.number().positive().max(100),
    default_rest_seconds: z.coerce.number().int().min(5).max(1800),
    auto_start_rest_timer: z.boolean(),
    sound_enabled: z.boolean(),
    vibration_enabled: z.boolean(),
    theme: z.enum(['dark', 'light', 'system']),
    default_training_goal: z.enum(TRAINING_GOALS).optional(),
    offline_suggestions_enabled: z.boolean().optional(),
    ai_coach_enabled: z.boolean().optional(),
    ai_provider: z.enum(['gemini', 'openai', 'custom_proxy']).optional(),
    ai_model: z.string().trim().max(80).optional(),
    ai_proxy_url: z.string().trim().url('Enter a valid URL').or(z.literal('')).optional(),
    default_rest_weekdays: z.array(z.number().int().min(0).max(6)).max(6).optional(),
    ranks_enabled: z.boolean().optional(),
    bodyweight_sex: z.enum(['male', 'female', 'unisex']).optional(),
    bodyweight_kg: z.coerce.number().min(20).max(400).nullable().optional(),
    bodyweight_log: z.array(z.any()).optional(),
    auto_check_updates: z.boolean().optional(),
    skipped_update_version: z.string().trim().max(40).nullable().optional(),
  })
  .refine((data) => data.default_max_reps >= data.default_min_reps, {
    message: 'Maximum reps must be greater than or equal to minimum reps',
    path: ['default_max_reps'],
  });

export const gymSchema = z.object({
  name: z.string().trim().min(1, 'Gym name is required').max(60),
  notes: z.string().trim().max(240).optional().default(''),
});

export const backupPayloadSchema = z.object({
  schema_version: z.number().int().positive(),
  exported_at: z.string(),
  app: z.literal('SMART GYM'),
  preferences: z.any().nullable(),
  gyms: z.array(z.any()).optional(),
  workout_templates: z.array(z.any()),
  workout_days: z.array(z.any()),
  custom_exercises: z.array(z.any()),
  workout_exercises: z.array(z.any()),
  progression_settings: z.array(z.any()),
  workout_sessions: z.array(z.any()),
  completed_exercises: z.array(z.any()),
  completed_sets: z.array(z.any()),
  exercise_progression_history: z.array(z.any()),
  personal_records: z.array(z.any()),
});
