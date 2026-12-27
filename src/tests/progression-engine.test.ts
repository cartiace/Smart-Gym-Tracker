import { describe, it, expect } from 'vitest';
import { buildLiveProgressionPreview, evaluateExerciseProgression } from '../lib/progression-engine';
import type { ActualSetRecord } from '../types/domain';

function makeSets(weightKg: number, repsList: number[], completed = true): ActualSetRecord[] {
  return repsList.map((reps, i) => ({
    setNumber: i + 1,
    weightKg,
    reps,
    isCompleted: completed,
    isSkipped: false,
    isWarmup: false,
  }));
}

describe('Progressive Overload Engine (All Sets Together)', () => {
  it('passes exact 6-workout sequence: 40 kg 8->9->10->11->12 -> 42.5 kg x 8', () => {
    let targetW: number | null = 40;
    let targetR: number | null = 8;

    const steps = [
      { actual: [8, 8, 8], expOutcome: 'rep_increase', expW: 40, expR: 9, expCycle: false },
      { actual: [9, 9, 9], expOutcome: 'rep_increase', expW: 40, expR: 10, expCycle: false },
      { actual: [10, 10, 10], expOutcome: 'rep_increase', expW: 40, expR: 11, expCycle: false },
      { actual: [11, 11, 11], expOutcome: 'rep_increase', expW: 40, expR: 12, expCycle: false },
      { actual: [12, 12, 12], expOutcome: 'weight_increase', expW: 42.5, expR: 8, expCycle: true },
    ] as const;

    for (const s of steps) {
      const res = evaluateExerciseProgression({
        enabled: true,
        minReps: 8,
        maxReps: 12,
        weightIncrementKg: 2.5,
        prescribedSetsCount: 3,
        currentTargetWeightKg: targetW,
        currentTargetReps: targetR,
        sets: makeSets(targetW!, [...s.actual]),
      });

      expect(res.outcome).toBe(s.expOutcome);
      expect(res.nextWeightKg).toBe(s.expW);
      expect(res.nextReps).toBe(s.expR);
      expect(res.cycleCompleted).toBe(s.expCycle);

      targetW = res.nextWeightKg;
      targetR = res.nextReps;
    }

    // Workout 6 recommendation must be 42.5 kg x 8 / 8 / 8
    expect(targetW).toBe(42.5);
    expect(targetR).toBe(8);
  });

  it('holds at 40 kg — 10 / 10 / 10 when actual is 40 kg — 10 / 10 / 8', () => {
    const res = evaluateExerciseProgression({
      enabled: true,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 40,
      currentTargetReps: 10,
      sets: makeSets(40, [10, 10, 8]),
    });

    expect(res.outcome).toBe('hold');
    expect(res.nextWeightKg).toBe(40);
    expect(res.nextReps).toBe(10);
    expect(res.reason).toContain('Set 3');
  });

  it('never increases weight if only some sets hit 12 reps (12 / 12 / 11)', () => {
    const res = evaluateExerciseProgression({
      enabled: true,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 40,
      currentTargetReps: 12,
      sets: makeSets(40, [12, 12, 11]),
    });

    expect(res.outcome).toBe('hold');
    expect(res.nextWeightKg).toBe(40);
    expect(res.nextReps).toBe(12);
    expect(res.cycleCompleted).toBe(false);
  });

  it('holds when a prescribed set is skipped or incomplete', () => {
    const skippedSets: ActualSetRecord[] = [
      { setNumber: 1, weightKg: 40, reps: 12, isCompleted: true, isSkipped: false },
      { setNumber: 2, weightKg: 40, reps: 12, isCompleted: true, isSkipped: false },
      { setNumber: 3, weightKg: 40, reps: 12, isCompleted: false, isSkipped: true },
    ];
    const res1 = evaluateExerciseProgression({
      enabled: true,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 40,
      currentTargetReps: 12,
      sets: skippedSets,
    });
    expect(res1.outcome).toBe('hold');
    expect(res1.nextWeightKg).toBe(40);

    // Incomplete (only 2 completed sets out of 3 prescribed)
    const res2 = evaluateExerciseProgression({
      enabled: true,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 40,
      currentTargetReps: 10,
      sets: makeSets(40, [10, 10]),
    });
    expect(res2.outcome).toBe('hold');
    expect(res2.nextReps).toBe(10);
  });

  it('holds if any prescribed set used a lower weight than target', () => {
    const res = evaluateExerciseProgression({
      enabled: true,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 40,
      currentTargetReps: 12,
      sets: [
        { setNumber: 1, weightKg: 40, reps: 12, isCompleted: true, isSkipped: false },
        { setNumber: 2, weightKg: 40, reps: 12, isCompleted: true, isSkipped: false },
        { setNumber: 3, weightKg: 37.5, reps: 12, isCompleted: true, isSkipped: false },
      ],
    });
    expect(res.outcome).toBe('hold');
    expect(res.nextWeightKg).toBe(40);
  });

  it('supports exercise-specific increments (e.g., Squat +5 kg, Lateral Raises +1 kg)', () => {
    const squat = evaluateExerciseProgression({
      enabled: true,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 100,
      currentTargetReps: 12,
      sets: makeSets(100, [12, 12, 12]),
    });
    expect(squat.nextWeightKg).toBe(105);
    expect(squat.nextReps).toBe(8);

    const lateral = evaluateExerciseProgression({
      enabled: true,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 1,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 7.5,
      currentTargetReps: 12,
      sets: makeSets(7.5, [12, 12, 12]),
    });
    expect(lateral.nextWeightKg).toBe(8.5);
    expect(lateral.nextReps).toBe(8);
  });

  it('ignores warmup sets and supports disabled auto-progression', () => {
    const res = evaluateExerciseProgression({
      enabled: true,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 60,
      currentTargetReps: 10,
      sets: [
        { setNumber: 0, weightKg: 20, reps: 15, isCompleted: true, isSkipped: false, isWarmup: true },
        ...makeSets(60, [10, 10, 10]),
      ],
    });
    expect(res.outcome).toBe('rep_increase');
    expect(res.nextReps).toBe(11);

    const disabled = evaluateExerciseProgression({
      enabled: false,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 60,
      currentTargetReps: 12,
      sets: makeSets(60, [12, 12, 12]),
    });
    expect(disabled.outcome).toBe('disabled');
    expect(disabled.nextWeightKg).toBe(60);
    expect(disabled.nextReps).toBe(12);
  });

  it('generates clear live preview states on exercise cards', () => {
    const settings = {
      enabled: true,
      min_reps: 8,
      max_reps: 12,
      weight_increment_kg: 2.5,
      current_target_weight_kg: 40,
      current_target_reps: 10,
      manual_override: false,
      manual_override_reason: null,
    };

    const pReady = buildLiveProgressionPreview(settings, 3, makeSets(40, [10, 10, 10], false), 'kg');
    expect(pReady.status).toBe('ready');
    expect(pReady.currentTargetLabel).toBe('40 kg — 10 / 10 / 10');

    const pMissed = buildLiveProgressionPreview(
      settings,
      3,
      [
        { setNumber: 1, weightKg: 40, reps: 10, isCompleted: true, isSkipped: false },
        { setNumber: 2, weightKg: 40, reps: 8, isCompleted: true, isSkipped: false },
        { setNumber: 3, weightKg: 40, reps: 10, isCompleted: false, isSkipped: false },
      ],
      'kg'
    );
    expect(pMissed.status).toBe('missed');

    const pDone = buildLiveProgressionPreview(settings, 3, makeSets(40, [10, 10, 10], true), 'kg');
    expect(pDone.status).toBe('rep_up');
    expect(pDone.headline).toContain('11 / 11 / 11');
  });

  it('infers working weight instead of 0 kg on first-time exercises with no starting weight', () => {
    const res = evaluateExerciseProgression({
      enabled: true,
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: null,
      currentTargetReps: 8,
      sets: makeSets(35, [7, 7, 6], true),
      unit: 'kg',
    });

    expect(res.outcome).toBe('hold');
    expect(res.previousTargetWeightKg).toBe(35);
    expect(res.nextWeightKg).toBe(35);
    expect(res.nextReps).toBe(8);
    expect(res.reason).toContain('35 kg');

    const preview = buildLiveProgressionPreview(
      {
        enabled: true,
        min_reps: 8,
        max_reps: 12,
        weight_increment_kg: 2.5,
        current_target_weight_kg: null,
        current_target_reps: 8,
        manual_override: false,
        manual_override_reason: null,
      },
      3,
      makeSets(35, [7, 7, 6], true),
      'kg'
    );
    expect(preview.currentTargetLabel).toBe('35 kg — 8 / 8 / 8');
    expect(preview.headline).toBe('Next: 35 kg — 8 / 8 / 8');

    const awaiting = buildLiveProgressionPreview(
      {
        enabled: true,
        min_reps: 8,
        max_reps: 12,
        weight_increment_kg: 2.5,
        current_target_weight_kg: null,
        current_target_reps: 8,
        manual_override: false,
        manual_override_reason: null,
      },
      3,
      makeSets(0, [8, 8, 8], false),
      'kg'
    );
    expect(awaiting.currentTargetLabel).toBe('3 sets × 8 reps');
    expect(awaiting.headline).not.toContain('0 kg');
  });
});
