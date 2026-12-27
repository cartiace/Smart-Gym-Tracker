-- SMART GYM — Intelligent Workout Tracker
-- PostgreSQL / Supabase Initial Schema Migration
-- Includes all core relational entities, strict RLS user isolation, indexes, and updated_at triggers.

create extension if not exists "pgcrypto";

-- Helper function for updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Public user profile mirroring auth.users
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  display_name text not null default 'Athlete',
  is_guest boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. User preferences
create table if not exists public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  weight_unit text not null default 'kg' check (weight_unit in ('kg', 'lbs')),
  default_min_reps integer not null default 8 check (default_min_reps >= 1 and default_min_reps <= 100),
  default_max_reps integer not null default 12 check (default_max_reps >= default_min_reps and default_max_reps <= 100),
  default_weight_increment_kg numeric(8,3) not null default 2.5 check (default_weight_increment_kg > 0),
  default_rest_seconds integer not null default 90 check (default_rest_seconds >= 5 and default_rest_seconds <= 1800),
  auto_start_rest_timer boolean not null default false,
  sound_enabled boolean not null default true,
  vibration_enabled boolean not null default true,
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  active_template_id uuid,
  last_completed_day_id uuid,
  updated_at timestamptz not null default now()
);

-- 3. Workout templates / splits
create table if not exists public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  is_active boolean not null default false,
  cycle_cursor_day_id uuid,
  cycle_position integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Workout days / training blocks (supports unlimited lengths & rest days)
create table if not exists public.workout_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  template_id uuid not null references public.workout_templates(id) on delete cascade,
  name text not null,
  day_type text not null default 'workout' check (day_type in ('workout', 'rest')),
  order_index integer not null default 0,
  color_accent text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Exercises (built-in catalog has user_id = null; custom exercises scoped by user_id)
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  name text not null,
  primary_muscle_group text not null check (primary_muscle_group in (
    'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms',
    'Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Abs and Core'
  )),
  secondary_muscle_groups text[] not null default '{}',
  equipment_type text not null default 'Barbell',
  description text not null default '',
  instructions text not null default '',
  image_url text,
  is_custom boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Exercises assigned to workout blocks
create table if not exists public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  template_id uuid not null references public.workout_templates(id) on delete cascade,
  workout_day_id uuid not null references public.workout_days(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  order_index integer not null default 0,
  target_sets integer not null default 3 check (target_sets >= 1 and target_sets <= 20),
  rest_seconds integer,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Independent per-exercise progressive overload settings & current target
create table if not exists public.progression_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  enabled boolean not null default true,
  method text not null default 'all_sets_together' check (method in ('all_sets_together')),
  min_reps integer not null default 8 check (min_reps >= 1 and min_reps <= 100),
  max_reps integer not null default 12 check (max_reps >= min_reps and max_reps <= 100),
  weight_increment_kg numeric(8,3) not null default 2.5 check (weight_increment_kg > 0),
  default_sets integer not null default 3 check (default_sets >= 1 and default_sets <= 20),
  starting_weight_kg numeric(8,3),
  current_target_weight_kg numeric(8,3),
  current_target_reps integer not null default 8,
  manual_override boolean not null default false,
  manual_override_reason text,
  last_recommendation_reason text,
  last_calculated_at timestamptz,
  updated_at timestamptz not null default now(),
  unique(user_id, exercise_id)
);

-- 8. Workout sessions (immutable snapshots once completed)
create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  template_id uuid references public.workout_templates(id) on delete set null,
  template_name_snapshot text not null default '',
  workout_day_id uuid references public.workout_days(id) on delete set null,
  workout_day_name_snapshot text not null,
  workout_type text not null default 'workout' check (workout_type in ('workout', 'rest')),
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'cancelled')),
  started_at timestamptz not null default now(),
  paused_at timestamptz,
  accumulated_pause_ms bigint not null default 0,
  completed_at timestamptz,
  duration_seconds integer not null default 0,
  total_volume_kg numeric(12,3) not null default 0,
  total_sets_completed integer not null default 0,
  total_reps_completed integer not null default 0,
  total_exercises integer not null default 0,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

-- 9. Completed exercises inside a session
create table if not exists public.completed_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  exercise_name_snapshot text not null,
  primary_muscle_group_snapshot text not null,
  equipment_type_snapshot text not null default 'Barbell',
  order_index integer not null default 0,
  prescribed_sets_count integer not null default 3,
  target_weight_kg_snapshot numeric(8,3),
  target_reps_snapshot integer,
  previous_summary_snapshot jsonb,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'skipped')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Individual sets inside a completed/active exercise
create table if not exists public.completed_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  completed_exercise_id uuid not null references public.completed_exercises(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  set_number integer not null,
  weight_kg numeric(8,3) not null default 0,
  reps integer not null default 0,
  is_completed boolean not null default false,
  is_skipped boolean not null default false,
  is_warmup boolean not null default false,
  completed_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 11. Historical progression decisions & completed cycles per exercise
create table if not exists public.exercise_progression_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  session_id uuid references public.workout_sessions(id) on delete set null,
  completed_exercise_id uuid references public.completed_exercises(id) on delete set null,
  recorded_at timestamptz not null default now(),
  prescribed_sets integer not null,
  actual_sets_data jsonb not null default '[]'::jsonb,
  previous_target_weight_kg numeric(8,3),
  previous_target_reps integer,
  next_recommended_weight_kg numeric(8,3) not null,
  next_recommended_reps integer not null,
  outcome text not null check (outcome in ('rep_increase', 'weight_increase', 'hold', 'manual_override', 'initial', 'disabled')),
  cycle_completed boolean not null default false,
  reason text not null,
  total_volume_kg numeric(12,3) not null default 0,
  best_set_weight_kg numeric(8,3) not null default 0,
  best_set_reps integer not null default 0
);

-- 12. Personal records
create table if not exists public.personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  completed_set_id uuid references public.completed_sets(id) on delete set null,
  record_type text not null check (record_type in ('max_weight', 'max_reps', 'estimated_1rm', 'max_volume')),
  value numeric(12,3) not null,
  weight_kg numeric(8,3),
  reps integer,
  achieved_at timestamptz not null default now()
);

-- Foreign keys back from templates/prefs (added after table creation)
alter table public.user_preferences
  add constraint fk_prefs_active_template foreign key (active_template_id) references public.workout_templates(id) on delete set null,
  add constraint fk_prefs_last_completed_day foreign key (last_completed_day_id) references public.workout_days(id) on delete set null;

alter table public.workout_templates
  add constraint fk_template_cycle_cursor foreign key (cycle_cursor_day_id) references public.workout_days(id) on delete set null;

-- Performance indexes
create index if not exists idx_workout_days_template on public.workout_days(template_id, order_index);
create index if not exists idx_workout_exercises_day on public.workout_exercises(workout_day_id, order_index);
create index if not exists idx_exercises_muscle on public.exercises(primary_muscle_group);
create index if not exists idx_exercises_user on public.exercises(user_id);
create index if not exists idx_sessions_user_status on public.workout_sessions(user_id, status, completed_at desc);
create index if not exists idx_completed_exercises_session on public.completed_exercises(session_id, order_index);
create index if not exists idx_completed_exercises_exercise on public.completed_exercises(user_id, exercise_id);
create index if not exists idx_completed_sets_ce on public.completed_sets(completed_exercise_id, set_number);
create index if not exists idx_prog_history_user_ex on public.exercise_progression_history(user_id, exercise_id, recorded_at desc);
create index if not exists idx_pr_user_ex on public.personal_records(user_id, exercise_id, achieved_at desc);

-- updated_at triggers
create trigger trg_users_updated_at before update on public.users for each row execute function public.set_updated_at();
create trigger trg_user_preferences_updated_at before update on public.user_preferences for each row execute function public.set_updated_at();
create trigger trg_workout_templates_updated_at before update on public.workout_templates for each row execute function public.set_updated_at();
create trigger trg_workout_days_updated_at before update on public.workout_days for each row execute function public.set_updated_at();
create trigger trg_exercises_updated_at before update on public.exercises for each row execute function public.set_updated_at();
create trigger trg_workout_exercises_updated_at before update on public.workout_exercises for each row execute function public.set_updated_at();
create trigger trg_progression_settings_updated_at before update on public.progression_settings for each row execute function public.set_updated_at();
create trigger trg_workout_sessions_updated_at before update on public.workout_sessions for each row execute function public.set_updated_at();
create trigger trg_completed_exercises_updated_at before update on public.completed_exercises for each row execute function public.set_updated_at();
create trigger trg_completed_sets_updated_at before update on public.completed_sets for each row execute function public.set_updated_at();

-- Enable Row Level Security on every table
alter table public.users enable row level security;
alter table public.user_preferences enable row level security;
alter table public.workout_templates enable row level security;
alter table public.workout_days enable row level security;
alter table public.exercises enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.progression_settings enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.completed_exercises enable row level security;
alter table public.completed_sets enable row level security;
alter table public.exercise_progression_history enable row level security;
alter table public.personal_records enable row level security;

-- RLS policies: strict per-user isolation
create policy "users_select_own" on public.users for select using (auth.uid() = id);
create policy "users_insert_own" on public.users for insert with check (auth.uid() = id);
create policy "users_update_own" on public.users for update using (auth.uid() = id);

create policy "prefs_own" on public.user_preferences for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "templates_own" on public.workout_templates for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "days_own" on public.workout_days for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Built-in exercises are readable by everyone; custom exercises strictly scoped to creator
create policy "exercises_select_builtin_or_own" on public.exercises for select using (user_id is null or auth.uid() = user_id);
create policy "exercises_insert_own" on public.exercises for insert with check (auth.uid() = user_id and is_custom = true);
create policy "exercises_update_own" on public.exercises for update using (auth.uid() = user_id and is_custom = true);
create policy "exercises_delete_own" on public.exercises for delete using (auth.uid() = user_id and is_custom = true);

create policy "workout_exercises_own" on public.workout_exercises for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "progression_settings_own" on public.progression_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "workout_sessions_own" on public.workout_sessions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "completed_exercises_own" on public.completed_exercises for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "completed_sets_own" on public.completed_sets for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "progression_history_own" on public.exercise_progression_history for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "personal_records_own" on public.personal_records for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Auto-provision user profile + default preferences on auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'display_name', split_part(coalesce(new.email, 'Athlete'), '@', 1)));

  insert into public.user_preferences (user_id)
  values (new.id);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
