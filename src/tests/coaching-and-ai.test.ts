import { describe, it, expect } from 'vitest';
import {
  detectExercisePlateau,
  evaluateExerciseProgression,
} from '../lib/progression-engine';
import {
  extractJsonObject,
  sanitizeAiExerciseSuggestion,
} from '../lib/ai-coach';
import { resolveEffectiveTrainingGoal } from '../lib/training-goals';
import type { ActualSetRecord } from '../types/domain';

function makeSets(
  weightKg: number,
  repsList: number[],
  effort?: ActualSetRecord['effort']
): ActualSetRecord[] {
  return repsList.map((reps, i) => ({
    setNumber: i + 1,
    weightKg,
    reps,
    isCompleted: true,
    isSkipped: false,
    isWarmup: false,
    effort: effort ?? null,
  }));
}

describe('Training-goal offline progression & AI guardrails', () => {
  it('resolves training goal hierarchy: exercise > template > global > hypertrophy', () => {
    expect(resolveEffectiveTrainingGoal({})).toBe('hypertrophy');
    expect(resolveEffectiveTrainingGoal({ preferences: { default_training_goal: 'endurance' } })).toBe('endurance');
    expect(
      resolveEffectiveTrainingGoal({
        preferences: { default_training_goal: 'endurance' },
        template: { training_goal: 'strength' },
      })
    ).toBe('strength');
    expect(
      resolveEffectiveTrainingGoal({
        preferences: { default_training_goal: 'endurance' },
        template: { training_goal: 'strength' },
        progression: { training_goal: 'plyo' },
      })
    ).toBe('plyo');
  });

  it('fast-tracks +2 reps when all prescribed sets hit target and are tagged easy', () => {
    const res = evaluateExerciseProgression({
      enabled: true,
      trainingGoal: 'hypertrophy',
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 40,
      currentTargetReps: 8,
      sets: makeSets(40, [8, 8, 8], 'easy'),
    });

    expect(res.outcome).toBe('rep_increase');
    expect(res.nextReps).toBe(10);
    expect(res.reason.toLowerCase()).toContain('easy');
  });

  it('holds load in maintenance mode even when all sets hit max reps', () => {
    const res = evaluateExerciseProgression({
      enabled: true,
      trainingGoal: 'maintenance',
      minReps: 8,
      maxReps: 12,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 60,
      currentTargetReps: 12,
      sets: makeSets(60, [12, 12, 12]),
    });

    expect(res.outcome).toBe('hold');
    expect(res.nextWeightKg).toBe(60);
    expect(res.nextReps).toBe(12);
  });

  it('never forces weight increases in plyo mode and holds quality on max effort', () => {
    const atMaxReps = evaluateExerciseProgression({
      enabled: true,
      trainingGoal: 'plyo',
      minReps: 3,
      maxReps: 6,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 4,
      currentTargetWeightKg: 10,
      currentTargetReps: 6,
      sets: makeSets(10, [6, 6, 6, 6], 'good'),
    });
    expect(atMaxReps.outcome).toBe('hold');
    expect(atMaxReps.nextWeightKg).toBe(10);
    expect(atMaxReps.cycleCompleted).toBe(false);

    const grindyPlyo = evaluateExerciseProgression({
      enabled: true,
      trainingGoal: 'plyo',
      minReps: 3,
      maxReps: 6,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 4,
      currentTargetWeightKg: 10,
      currentTargetReps: 4,
      sets: makeSets(10, [4, 4, 4, 4], 'max'),
    });
    expect(grindyPlyo.outcome).toBe('hold');
    expect(grindyPlyo.nextReps).toBe(4);
  });

  it('gates power load jumps when a set is tagged max effort', () => {
    const grindyPower = evaluateExerciseProgression({
      enabled: true,
      trainingGoal: 'power',
      minReps: 3,
      maxReps: 5,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 80,
      currentTargetReps: 5,
      sets: makeSets(80, [5, 5, 5], 'max'),
    });
    expect(grindyPower.outcome).toBe('hold');
    expect(grindyPower.nextWeightKg).toBe(80);

    const crispPower = evaluateExerciseProgression({
      enabled: true,
      trainingGoal: 'power',
      minReps: 3,
      maxReps: 5,
      weightIncrementKg: 2.5,
      prescribedSetsCount: 3,
      currentTargetWeightKg: 80,
      currentTargetReps: 5,
      sets: makeSets(80, [5, 5, 5], 'good'),
    });
    expect(crispPower.outcome).toBe('weight_increase');
    expect(crispPower.nextWeightKg).toBe(82.5);
    expect(crispPower.nextReps).toBe(3);
  });

  it('detects plateaus after 3 consecutive hold sessions and suggests a 10% deload', () => {
    const twoHolds = detectExercisePlateau(
      [
        { session_id: 's2', recorded_at: '2026-12-20T00:00:00Z', outcome: 'hold', next_recommended_weight_kg: 100 },
        { session_id: 's1', recorded_at: '2026-12-15T00:00:00Z', outcome: 'hold', next_recommended_weight_kg: 100 },
      ],
      100,
      'kg'
    );
    expect(twoHolds.isPlateau).toBe(false);

    const threeHolds = detectExercisePlateau(
      [
        { session_id: 's3', recorded_at: '2026-12-25T00:00:00Z', outcome: 'hold', next_recommended_weight_kg: 100 },
        { session_id: 's2', recorded_at: '2026-12-20T00:00:00Z', outcome: 'hold', next_recommended_weight_kg: 100 },
        { session_id: 's1', recorded_at: '2026-12-15T00:00:00Z', outcome: 'hold', next_recommended_weight_kg: 100 },
        { session_id: 's0', recorded_at: '2026-12-10T00:00:00Z', outcome: 'rep_increase', next_recommended_weight_kg: 100 },
      ],
      100,
      'kg'
    );
    expect(threeHolds.isPlateau).toBe(true);
    expect(threeHolds.consecutiveHolds).toBe(3);
    expect(threeHolds.deloadWeightKg).toBe(90);
  });

  it('parses fenced JSON and clamps unsafe AI recommendations', () => {
    const parsed = extractJsonObject('```json\n{"ok":true,"val":42}\n```');
    expect(parsed).toEqual({ ok: true, val: 42 });

    const clampedUp = sanitizeAiExerciseSuggestion(
      {
        recommended_weight_kg: 120,
        recommended_reps: 8,
        recommended_sets: 3,
        recommended_rest_seconds: 120,
        headline: 'Big jump',
        reason: 'Push harder',
      },
      {
        trainingGoal: 'hypertrophy',
        weightIncrementKg: 2.5,
        currentTargetWeightKg: 40,
        recentSessions: [],
      }
    );
    expect(clampedUp.clamped).toBe(true);
    expect(clampedUp.recommended_weight_kg).toBe(46); // max(2*2.5=5, 15% of 40=6) => 46

    const clampedPlyo = sanitizeAiExerciseSuggestion(
      {
        recommended_weight_kg: 20,
        recommended_reps: 5,
        recommended_sets: 4,
        recommended_rest_seconds: 150,
        headline: 'Add weight',
        reason: 'Try heavier',
      },
      {
        trainingGoal: 'plyo',
        weightIncrementKg: 2.5,
        currentTargetWeightKg: 10,
        recentSessions: [],
      }
    );
    expect(clampedPlyo.clamped).toBe(true);
    expect(clampedPlyo.recommended_weight_kg).toBe(10);

    const clampedDeload = sanitizeAiExerciseSuggestion(
      {
        recommended_weight_kg: 20,
        recommended_reps: 8,
        recommended_sets: 3,
        recommended_rest_seconds: 90,
        headline: 'Heavy deload',
        reason: 'Recover',
      },
      {
        trainingGoal: 'strength',
        weightIncrementKg: 2.5,
        currentTargetWeightKg: 100,
        recentSessions: [],
      }
    );
    expect(clampedDeload.clamped).toBe(true);
    expect(clampedDeload.recommended_weight_kg).toBe(70);
  });
});
