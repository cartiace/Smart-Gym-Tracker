import { describe, it, expect, vi, afterEach } from 'vitest';
import { computeWorkoutStreak } from '../lib/analytics-engine';
import { generateWorkoutCalendarIcs } from '../lib/calendar-ics';
import { computeExerciseRank, isRankSupportedExercise, RANK_TIERS } from '../lib/strength-ranks';
import { generateWarmupSets } from '../lib/warmup-generator';
import type { WorkoutSession } from '../types/domain';

function makeSession(iso: string, type: 'workout' | 'rest' = 'workout', name = 'Push'): WorkoutSession {
  return {
    id: `s-${iso}-${type}`,
    user_id: 'u1',
    gym_id: 'g1',
    gym_name_snapshot: 'Main Gym',
    template_id: 't1',
    template_name_snapshot: 'PPLUL',
    workout_day_id: 'd1',
    workout_day_name_snapshot: name,
    workout_type: type,
    status: 'completed',
    started_at: iso,
    paused_at: null,
    accumulated_pause_ms: 0,
    completed_at: iso,
    duration_seconds: 3600,
    total_volume_kg: type === 'workout' ? 2000 : 0,
    total_sets_completed: type === 'workout' ? 9 : 0,
    total_reps_completed: type === 'workout' ? 90 : 0,
    total_exercises: type === 'workout' ? 3 : 0,
    notes: '',
    updated_at: iso,
  };
}

describe('Default rest days, calendar ICS, custom strength ranks & warm-up generator', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('bridges configured default rest weekdays (Sat & Sun) and counts bonus Saturday workout', () => {
    // Fix date to Monday 2027-01-04 12:00 local
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 4, 12, 0, 0));

    const sessions = [
      makeSession(new Date(2027, 0, 1, 18, 0, 0).toISOString(), 'workout', 'Upper'), // Fri Jan 1
      makeSession(new Date(2026, 11, 31, 18, 0, 0).toISOString(), 'workout', 'Legs'), // Thu Dec 31
      makeSession(new Date(2026, 11, 30, 18, 0, 0).toISOString(), 'rest', 'Rest Day'), // Wed Dec 30 logged rest
      makeSession(new Date(2026, 11, 29, 18, 0, 0).toISOString(), 'workout', 'Pull'), // Tue Dec 29
      makeSession(new Date(2026, 11, 28, 18, 0, 0).toISOString(), 'workout', 'Push'), // Mon Dec 28
    ];

    // Sat Jan 2 & Sun Jan 3 are default rest days -> Fri+Thu+Tue+Mon = 4 workouts intact!
    expect(computeWorkoutStreak(sessions, [6, 0])).toBe(4);

    // Bonus workout on Saturday Jan 2 adds to streak (5)!
    const withBonusSat = [
      ...sessions,
      makeSession(new Date(2027, 0, 2, 11, 0, 0).toISOString(), 'workout', 'Make-up Push'),
    ];
    expect(computeWorkoutStreak(withBonusSat, [6, 0])).toBe(5);
  });

  it('generates valid RFC 5545 .ics calendar skipping default rest days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 1, 9, 0, 0)); // Fri

    const ics = generateWorkoutCalendarIcs({
      sessions: [makeSession(new Date(2026, 11, 31, 18, 0, 0).toISOString(), 'workout', 'Push')],
      activeTemplate: {
        id: 't1',
        user_id: 'u1',
        name: 'PPL',
        description: '',
        is_active: true,
        cycle_cursor_day_id: 'd1',
        cycle_position: 0,
        archived_at: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
      templateDays: [
        { id: 'd1', user_id: 'u1', template_id: 't1', name: 'Push', day_type: 'workout', order_index: 0, color_accent: null, notes: '', created_at: '', updated_at: '' },
        { id: 'd2', user_id: 'u1', template_id: 't1', name: 'Pull', day_type: 'workout', order_index: 1, color_accent: null, notes: '', created_at: '', updated_at: '' },
      ],
      defaultRestWeekdays: [6, 0],
      unit: 'kg',
    });

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:SMART GYM: Push');
    expect(ics).toContain('SUMMARY:SMART GYM: Default Rest Day');
    expect(ics).toContain('SUMMARY:SMART GYM (Planned): Pull');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('ranks standardized free-weight lifts across the 8 custom crest tiers and excludes machines', () => {
    expect(RANK_TIERS.length).toBe(8);
    expect(isRankSupportedExercise('ex-barbell-bench-press')).toBe(true);
    expect(isRankSupportedExercise('ex-pec-deck-fly')).toBe(false);

    // 75 kg lifter benching 75 kg x 1 -> 1.0x BW -> Titanium Core (~50th pct) for male
    const bench = computeExerciseRank({
      exerciseId: 'ex-barbell-bench-press',
      bestWeightKg: 75,
      bestReps: 1,
      bodyweightKg: 75,
      sex: 'male',
    });
    expect(bench).not.toBeNull();
    expect(bench!.tier.name).toBe('Titanium Core');
    expect(bench!.percentile).toBeGreaterThanOrEqual(48);
    expect(bench!.percentile).toBeLessThanOrEqual(52);
    expect(bench!.nextTier?.name).toBe('Volt Striker');
    expect(bench!.kgToNextRank).toBeGreaterThan(0);

    // Elite/Mythic squat check: 75 kg lifter squatting 190 kg x 1 -> 2.53x BW -> Mythic Atlas
    const squat = computeExerciseRank({
      exerciseId: 'ex-barbell-squat',
      bestWeightKg: 190,
      bestReps: 1,
      bodyweightKg: 75,
      sex: 'male',
    });
    expect(squat!.tier.name).toBe('Mythic Atlas');
    expect(squat!.nextTier).toBeNull();
  });

  it('generates progressive warm-up ramp strictly below working weight', () => {
    const barbell = generateWarmupSets(100, 'Barbell', 'kg');
    expect(barbell.length).toBeGreaterThanOrEqual(3);
    expect(barbell[0].weight_kg).toBe(20);
    expect(barbell.every((w) => w.weight_kg < 100)).toBe(true);

    const db = generateWarmupSets(20, 'Dumbbell', 'kg');
    expect(db.length).toBe(2);
    expect(db.every((w) => w.weight_kg > 0 && w.weight_kg < 20)).toBe(true);

    expect(generateWarmupSets(0, 'Barbell', 'kg')).toEqual([]);
  });
});
