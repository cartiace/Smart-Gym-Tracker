-- SMART GYM Migration 0002: Multiple Gyms & Exercise Swaps
-- Dumbbell & Barbell exercises use gym_id = '__shared__' (unified across all gyms).
-- All other equipment types (Cable, Machine, Smith Machine, etc.) track independently per gym.

create table if not exists public.gyms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gyms_user on public.gyms(user_id);

drop trigger if exists trg_gyms_updated_at on public.gyms;
create trigger trg_gyms_updated_at
  before update on public.gyms
  for each row execute function public.set_updated_at();

alter table public.gyms enable row level security;
drop policy if exists "gyms_own" on public.gyms;
create policy "gyms_own" on public.gyms
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Active gym preference
alter table public.user_preferences
  add column if not exists active_gym_id uuid references public.gyms(id) on delete set null;

-- Session gym snapshots
alter table public.workout_sessions
  add column if not exists gym_id uuid references public.gyms(id) on delete set null,
  add column if not exists gym_name_snapshot text not null default 'Main Gym';

-- Exercise swap snapshots
alter table public.completed_exercises
  add column if not exists replaced_exercise_id_snapshot uuid references public.exercises(id) on delete set null,
  add column if not exists replaced_exercise_name_snapshot text;

-- Per-gym progression scoping (uses '__shared__' for Dumbbell/Barbell, gym UUID text for machines/cables)
alter table public.progression_settings
  add column if not exists gym_id text not null default '__shared__';

alter table public.progression_settings
  drop constraint if exists progression_settings_user_id_exercise_id_key;

alter table public.progression_settings
  add constraint progression_settings_user_gym_exercise_key unique (user_id, gym_id, exercise_id);

alter table public.exercise_progression_history
  add column if not exists gym_id text not null default '__shared__';

alter table public.personal_records
  add column if not exists gym_id text not null default '__shared__';

create index if not exists idx_prog_history_user_gym_ex
  on public.exercise_progression_history(user_id, gym_id, exercise_id, recorded_at desc);

create index if not exists idx_pr_user_gym_ex
  on public.personal_records(user_id, gym_id, exercise_id, achieved_at desc);

create index if not exists idx_sessions_user_gym
  on public.workout_sessions(user_id, gym_id, completed_at desc);
