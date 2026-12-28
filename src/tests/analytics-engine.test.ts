import { describe, it, expect } from 'vitest';
import {
  computeExerciseSummaries,
  computeWorkoutStreak,
  detectNewPersonalRecords,
  generateSmartInsights,
} from '../lib/analytics-engine';
import type { CompletedExercise, CompletedSet, Exercise, PersonalRecord, WorkoutSession } from '../types/domain';

describe('Analytics Engine (Strict Real-Data Accuracy)', () => {
  it('detects max weight, max reps, estimated 1RM, and max volume PRs accurately', () => {
    const existing: PersonalRecord[] = [];
    const sets: CompletedSet[] = [
      {
        id: 's1',
        user_id: 'u1',
        session_id: 'sess1',
        completed_exercise_id: 'ce1',
        exercise_id: 'ex-bench',
        set_number: 1,
        weight_kg: 40,
        reps: 10,
        is_completed: true,
        is_skipped: false,
        is_warmup: false,
        completed_at: '2026-12-01T10:00:00Z',
        notes: '',
        created_at: '',
        updated_at: '',
      },
      {
        id: 's2',
        user_id: 'u1',
        session_id: 'sess1',
        completed_exercise_id: 'ce1',
        exercise_id: 'ex-bench',
        set_number: 2,
        weight_kg: 45,
        reps: 8,
        is_completed: true,
        is_skipped: false,
        is_warmup: false,
        completed_at: '2026-12-01T10:02:00Z',
        notes: '',
        created_at: '',
        updated_at: '',
      },
    ];

    const prs = detectNewPersonalRecords(existing, [
      { exercise_id: 'ex-bench', exercise_name_snapshot: 'Barbell Bench Press', sets },
    ]);

    expect(prs.find((p) => p.record_type === 'max_weight')?.value).toBe(45);
    expect(prs.find((p) => p.record_type === 'max_reps')?.value).toBe(10);
    expect(prs.find((p) => p.record_type === 'max_volume')?.value).toBe(40 * 10 + 45 * 8);
    expect(prs.find((p) => p.record_type === 'estimated_1rm')?.value).toBeGreaterThan(50);
  });

  it('produces zero fabricated insights when no workouts exist', () => {
    const insights = generateSmartInsights(
      { sessions: [], completedExercises: [], completedSets: [], personalRecords: [], exercises: [] },
      'kg'
    );
    expect(insights).toEqual([]);
  });

  it('detects improving trend and generates real improvement insight', () => {
    const exercises: Exercise[] = [
      {
        id: 'ex-bench',
        user_id: null,
        name: 'Bench Press',
        primary_muscle_group: 'Chest',
        secondary_muscle_groups: [],
        equipment_type: 'Barbell',
        description: '',
        instructions: '',
        image_url: null,
        is_custom: false,
        created_at: '',
        updated_at: '',
      },
    ];

    const sessions: WorkoutSession[] = [
      {
        id: 'sess-1',
        user_id: 'u1',
        gym_id: 'g1',
        gym_name_snapshot: 'Main Gym',
        template_id: null,
        template_name_snapshot: 'PPL',
        workout_day_id: null,
        workout_day_name_snapshot: 'Push',
        workout_type: 'workout',
        status: 'completed',
        started_at: '2026-12-10T10:00:00Z',
        paused_at: null,
        accumulated_pause_ms: 0,
        completed_at: '2026-12-10T11:00:00Z',
        duration_seconds: 3600,
        total_volume_kg: 1200,
        total_sets_completed: 3,
        total_reps_completed: 30,
        total_exercises: 1,
        notes: '',
        updated_at: '',
      },
      {
        id: 'sess-2',
        user_id: 'u1',
        gym_id: 'g1',
        gym_name_snapshot: 'Main Gym',
        template_id: null,
        template_name_snapshot: 'PPL',
        workout_day_id: null,
        workout_day_name_snapshot: 'Push',
        workout_type: 'workout',
        status: 'completed',
        started_at: '2026-12-14T10:00:00Z',
        paused_at: null,
        accumulated_pause_ms: 0,
        completed_at: '2026-12-14T11:00:00Z',
        duration_seconds: 3600,
        total_volume_kg: 1350,
        total_sets_completed: 3,
        total_reps_completed: 30,
        total_exercises: 1,
        notes: '',
        updated_at: '',
      },
    ];

    const ces: CompletedExercise[] = [
      {
        id: 'ce-1',
        user_id: 'u1',
        session_id: 'sess-1',
        exercise_id: 'ex-bench',
        exercise_name_snapshot: 'Bench Press',
        primary_muscle_group_snapshot: 'Chest',
        equipment_type_snapshot: 'Barbell',
        order_index: 0,
        prescribed_sets_count: 3,
        target_weight_kg_snapshot: 40,
        target_reps_snapshot: 10,
        previous_summary_snapshot: null,
        status: 'completed',
        notes: '',
        created_at: '',
        updated_at: '',
      },
      {
        id: 'ce-2',
        user_id: 'u1',
        session_id: 'sess-2',
        exercise_id: 'ex-bench',
        exercise_name_snapshot: 'Bench Press',
        primary_muscle_group_snapshot: 'Chest',
        equipment_type_snapshot: 'Barbell',
        order_index: 0,
        prescribed_sets_count: 3,
        target_weight_kg_snapshot: 45,
        target_reps_snapshot: 10,
        previous_summary_snapshot: null,
        status: 'completed',
        notes: '',
        created_at: '',
        updated_at: '',
      },
    ];

    const sets: CompletedSet[] = [
      { id: 'a1', user_id: 'u1', session_id: 'sess-1', completed_exercise_id: 'ce-1', exercise_id: 'ex-bench', set_number: 1, weight_kg: 40, reps: 10, is_completed: true, is_skipped: false, is_warmup: false, completed_at: '', notes: '', created_at: '', updated_at: '' },
      { id: 'a2', user_id: 'u1', session_id: 'sess-2', completed_exercise_id: 'ce-2', exercise_id: 'ex-bench', set_number: 1, weight_kg: 45, reps: 10, is_completed: true, is_skipped: false, is_warmup: false, completed_at: '', notes: '', created_at: '', updated_at: '' },
    ];

    const summaries = computeExerciseSummaries(
      { sessions, completedExercises: ces, completedSets: sets, personalRecords: [], exercises },
      'all'
    );
    expect(summaries[0].status).toBe('improving');
    expect(summaries[0].weightDeltaKg).toBe(5);

    const insights = generateSmartInsights(
      { sessions, completedExercises: ces, completedSets: sets, personalRecords: [], exercises },
      'kg'
    );
    expect(insights.some((i) => i.message.includes('40 kg to 45 kg'))).toBe(true);
  });

  it('preserves workout streak across 2-day rest weekends (5-on/2-off) and logged rest days', () => {
    const daysAgoIso = (daysAgo: number) => {
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() - daysAgo);
      return d.toISOString();
    };

    const makeSess = (id: string, daysAgo: number, type: 'workout' | 'rest'): WorkoutSession => ({
      id,
      user_id: 'u1',
      gym_id: 'g1',
      gym_name_snapshot: 'Main Gym',
      template_id: null,
      template_name_snapshot: 'PPLUL',
      workout_day_id: null,
      workout_day_name_snapshot: type === 'rest' ? 'Rest Day' : 'Push',
      workout_type: type,
      status: 'completed',
      started_at: daysAgoIso(daysAgo),
      paused_at: null,
      accumulated_pause_ms: 0,
      completed_at: daysAgoIso(daysAgo),
      duration_seconds: type === 'rest' ? 0 : 3600,
      total_volume_kg: type === 'rest' ? 0 : 1000,
      total_sets_completed: type === 'rest' ? 0 : 3,
      total_reps_completed: type === 'rest' ? 0 : 24,
      total_exercises: type === 'rest' ? 0 : 1,
      notes: '',
      updated_at: '',
    });

    // 5 workouts with 2 consecutive rest days off in between (gap = 3 days) -> streak = 5!
    const fiveOnTwoOff = [
      makeSess('w1', 0, 'workout'), // e.g., Monday
      // 1 and 2 days ago = Sun & Sat off (unlogged!)
      makeSess('w2', 3, 'workout'), // Friday
      makeSess('w3', 4, 'workout'), // Thursday
      makeSess('w4', 5, 'workout'), // Wednesday
      makeSess('w5', 6, 'workout'), // Tuesday
    ];
    expect(computeWorkoutStreak(fiveOnTwoOff)).toBe(5);

    // Busy Tuesday replaced by Saturday -> Mon(7), [Tue off], Wed(5), Thu(4), Fri(3), Sat(2), [Sun off], Mon(0) -> streak = 6!
    const flexibleWeek = [
      makeSess('f1', 0, 'workout'),
      makeSess('f2', 2, 'workout'),
      makeSess('f3', 3, 'workout'),
      makeSess('f4', 4, 'workout'),
      makeSess('f5', 5, 'workout'),
      makeSess('f6', 7, 'workout'),
    ];
    expect(computeWorkoutStreak(flexibleWeek)).toBe(6);

    // Logged rest days bridge longer breaks without inflating workout streak count
    const withLoggedRest = [
      makeSess('r1', 0, 'rest'),
      makeSess('r2', 2, 'rest'),
      makeSess('w-prev', 4, 'workout'),
    ];
    expect(computeWorkoutStreak(withLoggedRest)).toBe(1);

    // 4+ unlogged inactive days resets streak honestly to 0
    const broken = [makeSess('old', 4, 'workout')];
    expect(computeWorkoutStreak(broken)).toBe(0);
  });
});
