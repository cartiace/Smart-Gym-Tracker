import type {
  ActualSetRecord,
  ExerciseProgressionHistory,
  ProgressionOutcome,
  ProgressionSettings,
  TrainingGoal,
  WeightUnit,
} from '../types/domain';
import { getTrainingGoalPreset } from './training-goals';
import { formatTargetPattern, formatWeight, roundWeight } from './utils';

export interface ProgressionEvaluationInput {
  enabled: boolean;
  trainingGoal?: TrainingGoal | null;
  minReps: number;
  maxReps: number;
  weightIncrementKg: number;
  prescribedSetsCount: number;
  currentTargetWeightKg: number | null;
  currentTargetReps: number | null;
  sets: ActualSetRecord[];
  unit?: WeightUnit;
}

export interface PlateauInfo {
  isPlateau: boolean;
  consecutiveHolds: number;
  deloadWeightKg: number | null;
  suggestion: string | null;
}

export interface ProgressionEvaluationResult {
  outcome: ProgressionOutcome;
  previousTargetWeightKg: number;
  previousTargetReps: number;
  nextWeightKg: number;
  nextReps: number;
  prescribedSets: number;
  completedPrescribedCount: number;
  setsHittingTarget: number;
  setsHittingMax: number;
  cycleCompleted: boolean;
  reason: string;
}

export interface LiveProgressionPreview {
  status: 'ready' | 'on_track' | 'missed' | 'rep_up' | 'weight_up' | 'hold' | 'disabled';
  currentTargetLabel: string;
  nextIfSuccessLabel: string;
  nextIfHoldLabel: string;
  headline: string;
  explanation: string;
  completedCount: number;
  prescribedCount: number;
  evaluation: ProgressionEvaluationResult;
}

const WEIGHT_EPSILON = 0.001;

export const DEFAULT_PROGRESSION_CONFIG = {
  enabled: true,
  method: 'all_sets_together' as const,
  min_reps: 8,
  max_reps: 12,
  weight_increment_kg: 2.5,
  default_sets: 3,
};

/**
 * Pure deterministic Progressive Overload Engine (ALL SETS TOGETHER method).
 *
 * Core Rules:
 * 1. Progression applies independently per exercise across its prescribed working sets.
 * 2. Only completed, non-skipped, non-warmup sets count toward progression.
 * 3. Every prescribed set must achieve >= currentTargetWeight and >= currentTargetReps to advance reps.
 * 4. Weight increases by weightIncrementKg ONLY when every prescribed set reaches >= maxReps
 *    at >= currentTargetWeight. After increasing weight, rep target resets to minReps.
 * 5. Any failed, skipped, incomplete, or under-weighted prescribed set holds the current target.
 */
export function evaluateExerciseProgression(input: ProgressionEvaluationInput): ProgressionEvaluationResult {
  const unit: WeightUnit = input.unit ?? 'kg';
  const goal: TrainingGoal = input.trainingGoal ?? 'hypertrophy';
  const goalPreset = getTrainingGoalPreset(goal);
  const minReps = Math.max(1, Math.floor(input.minReps));
  const maxReps = Math.max(minReps, Math.floor(input.maxReps));
  const weightIncrementKg = Math.max(0.1, roundWeight(input.weightIncrementKg));
  const prescribedSets = Math.max(1, Math.floor(input.prescribedSetsCount));

  const workingSets = [...input.sets]
    .filter((s) => !s.isWarmup)
    .sort((a, b) => a.setNumber - b.setNumber);

  const completedSets = workingSets.filter((s) => s.isCompleted && !s.isSkipped && s.reps > 0);
  const firstKnownWeight =
    completedSets.find((s) => s.weightKg > 0)?.weightKg ??
    workingSets.find((s) => s.weightKg > 0)?.weightKg ??
    completedSets[0]?.weightKg ??
    workingSets[0]?.weightKg ??
    0;

  const previousTargetWeightKg = roundWeight(
    input.currentTargetWeightKg !== null && input.currentTargetWeightKg !== undefined
      ? input.currentTargetWeightKg
      : firstKnownWeight
  );

  const previousTargetReps =
    input.currentTargetReps !== null && input.currentTargetReps !== undefined && input.currentTargetReps > 0
      ? Math.floor(input.currentTargetReps)
      : minReps;

  // Consider strictly the prescribed working sets slice (1..prescribedSets)
  const prescribedSlice = workingSets.slice(0, prescribedSets);
  const completedPrescribedSets = prescribedSlice.filter(
    (s) => s.isCompleted && !s.isSkipped && s.reps > 0
  );

  const setsHittingTarget = completedPrescribedSets.filter(
    (s) => s.weightKg + WEIGHT_EPSILON >= previousTargetWeightKg && s.reps >= previousTargetReps
  ).length;

  const setsHittingMax = completedPrescribedSets.filter(
    (s) => s.weightKg + WEIGHT_EPSILON >= previousTargetWeightKg && s.reps >= maxReps
  ).length;

  if (!input.enabled) {
    return {
      outcome: 'disabled',
      previousTargetWeightKg,
      previousTargetReps,
      nextWeightKg: previousTargetWeightKg,
      nextReps: previousTargetReps,
      prescribedSets,
      completedPrescribedCount: completedPrescribedSets.length,
      setsHittingTarget,
      setsHittingMax,
      cycleCompleted: false,
      reason: 'Auto-progression is disabled for this exercise. Current target remains unchanged.',
    };
  }

  if (goal === 'maintenance') {
    return {
      outcome: 'hold',
      previousTargetWeightKg,
      previousTargetReps,
      nextWeightKg: previousTargetWeightKg,
      nextReps: previousTargetReps,
      prescribedSets,
      completedPrescribedCount: completedPrescribedSets.length,
      setsHittingTarget,
      setsHittingMax,
      cycleCompleted: false,
      reason: `Maintenance / deload goal active — holding at ${formatTargetPattern(previousTargetWeightKg, previousTargetReps, prescribedSets, unit)} to preserve strength while recovering.`,
    };
  }

  const hasAllPrescribedSets =
    prescribedSlice.length >= prescribedSets &&
    completedPrescribedSets.length === prescribedSets;

  const anyMaxEffort = prescribedSlice.some((s) => s.effort === 'max');
  const allEasyEffort =
    hasAllPrescribedSets && prescribedSlice.every((s) => s.effort === 'easy');

  const allHitMax =
    hasAllPrescribedSets &&
    prescribedSlice.every(
      (s) => s.weightKg + WEIGHT_EPSILON >= previousTargetWeightKg && s.reps >= maxReps
    );

  const allHitTarget =
    hasAllPrescribedSets &&
    prescribedSlice.every(
      (s) => s.weightKg + WEIGHT_EPSILON >= previousTargetWeightKg && s.reps >= previousTargetReps
    );

  if (allHitMax) {
    const achievedFloorWeight = roundWeight(
      Math.max(
        previousTargetWeightKg,
        Math.min(...prescribedSlice.map((s) => s.weightKg))
      )
    );

    if (!goalPreset.progressLoadAutomatically) {
      return {
        outcome: 'hold',
        previousTargetWeightKg,
        previousTargetReps,
        nextWeightKg: achievedFloorWeight,
        nextReps: maxReps,
        prescribedSets,
        completedPrescribedCount: completedPrescribedSets.length,
        setsHittingTarget,
        setsHittingMax,
        cycleCompleted: false,
        reason: `${goalPreset.shortLabel} mode: all ${prescribedSets} sets hit ${maxReps}+ reps. Holding load at ${formatWeight(achievedFloorWeight, unit)} to prioritize speed, height, and landing quality (adjust weight manually if desired).`,
      };
    }

    if (goalPreset.explosiveFocus && anyMaxEffort) {
      return {
        outcome: 'hold',
        previousTargetWeightKg,
        previousTargetReps,
        nextWeightKg: achievedFloorWeight,
        nextReps: maxReps,
        prescribedSets,
        completedPrescribedCount: completedPrescribedSets.length,
        setsHittingTarget,
        setsHittingMax,
        cycleCompleted: false,
        reason: `${goalPreset.shortLabel} mode: hit ${maxReps} reps, but at least one set was tagged Max effort. Repeating ${formatWeight(achievedFloorWeight, unit)} × ${maxReps} until bar speed stays crisp.`,
      };
    }

    const nextWeightKg = roundWeight(achievedFloorWeight + weightIncrementKg);
    const effortNote = anyMaxEffort ? ' Keep form sharp at the new weight.' : '';
    return {
      outcome: 'weight_increase',
      previousTargetWeightKg,
      previousTargetReps,
      nextWeightKg,
      nextReps: minReps,
      prescribedSets,
      completedPrescribedCount: completedPrescribedSets.length,
      setsHittingTarget,
      setsHittingMax,
      cycleCompleted: true,
      reason: `All ${prescribedSets} prescribed sets hit ${maxReps}+ reps at ${formatWeight(achievedFloorWeight, unit)}. Increasing weight by ${formatWeight(weightIncrementKg, unit)} and resetting to ${minReps} reps.${effortNote}`,
    };
  }

  if (allHitTarget) {
    if (goal === 'plyo' && anyMaxEffort) {
      return {
        outcome: 'hold',
        previousTargetWeightKg,
        previousTargetReps,
        nextWeightKg: previousTargetWeightKg,
        nextReps: previousTargetReps,
        prescribedSets,
        completedPrescribedCount: completedPrescribedSets.length,
        setsHittingTarget,
        setsHittingMax,
        cycleCompleted: false,
        reason: `Plyo mode: at least one set was tagged Max effort. Holding at ${formatTargetPattern(previousTargetWeightKg, previousTargetReps, prescribedSets, unit)} to protect explosiveness and rest fully between sets.`,
      };
    }

    const achievedFloorWeight = roundWeight(
      Math.max(
        previousTargetWeightKg,
        Math.min(...prescribedSlice.map((s) => s.weightKg))
      )
    );
    const minAchievedReps = Math.min(...prescribedSlice.map((s) => s.reps));
    const repJump = allEasyEffort && previousTargetReps + 1 < maxReps ? 2 : 1;
    const nextReps = Math.min(maxReps, Math.max(previousTargetReps, minAchievedReps) + repJump);
    const exceededTarget = minAchievedReps > previousTargetReps;

    return {
      outcome: 'rep_increase',
      previousTargetWeightKg,
      previousTargetReps,
      nextWeightKg: achievedFloorWeight,
      nextReps,
      prescribedSets,
      completedPrescribedCount: completedPrescribedSets.length,
      setsHittingTarget,
      setsHittingMax,
      cycleCompleted: false,
      reason: allEasyEffort && repJump === 2
        ? `All ${prescribedSets} sets hit ${minAchievedReps}+ reps and felt Easy — fast-tracking +2 reps to ${nextReps} reps at ${formatWeight(achievedFloorWeight, unit)}.`
        : exceededTarget
        ? `Exceeded target (${previousTargetReps} reps) — all ${prescribedSets} sets reached ${minAchievedReps}+ reps at ${formatWeight(achievedFloorWeight, unit)}. Advancing to ${nextReps} reps.`
        : `All ${prescribedSets} prescribed sets achieved ${previousTargetReps} reps at ${formatWeight(achievedFloorWeight, unit)}. Increasing rep target by +1 to ${nextReps} reps.`,
    };
  }

  // Otherwise HOLD at current target with a clear diagnostic explanation
  const missedSetNumbers: number[] = [];
  const skippedOrIncompleteNumbers: number[] = [];
  const underWeightNumbers: number[] = [];

  for (let i = 0; i < prescribedSets; i++) {
    const setObj = prescribedSlice[i];
    const labelNum = setObj ? setObj.setNumber : i + 1;
    if (!setObj || setObj.isSkipped || !setObj.isCompleted || setObj.reps <= 0) {
      skippedOrIncompleteNumbers.push(labelNum);
    } else if (setObj.weightKg + WEIGHT_EPSILON < previousTargetWeightKg) {
      underWeightNumbers.push(labelNum);
    } else if (setObj.reps < previousTargetReps) {
      missedSetNumbers.push(labelNum);
    }
  }

  const reasons: string[] = [];
  if (skippedOrIncompleteNumbers.length > 0) {
    reasons.push(
      `Set${skippedOrIncompleteNumbers.length > 1 ? 's' : ''} ${skippedOrIncompleteNumbers.join(', ')} incomplete or skipped`
    );
  }
  if (underWeightNumbers.length > 0) {
    reasons.push(
      `Set${underWeightNumbers.length > 1 ? 's' : ''} ${underWeightNumbers.join(', ')} below target weight (${formatWeight(previousTargetWeightKg, unit)})`
    );
  }
  if (missedSetNumbers.length > 0) {
    reasons.push(
      `Set${missedSetNumbers.length > 1 ? 's' : ''} ${missedSetNumbers.join(', ')} below ${previousTargetReps} reps`
    );
  }

  const detail = reasons.length > 0 ? reasons.join('; ') : 'Not all prescribed sets met target';

  return {
    outcome: 'hold',
    previousTargetWeightKg,
    previousTargetReps,
    nextWeightKg: previousTargetWeightKg,
    nextReps: previousTargetReps,
    prescribedSets,
    completedPrescribedCount: completedPrescribedSets.length,
    setsHittingTarget,
    setsHittingMax,
    cycleCompleted: false,
    reason: `Holding at ${formatTargetPattern(previousTargetWeightKg, previousTargetReps, prescribedSets, unit)} (${detail}). Repeat this target next workout.`,
  };
}

/**
 * Detects a plateau when the most recent 3+ progression events for an exercise (in the same gym scope)
 * ended in 'hold' with no upward progress.
 */
export function detectExercisePlateau(
  historyRows: Pick<ExerciseProgressionHistory, 'recorded_at' | 'outcome' | 'next_recommended_weight_kg' | 'session_id'>[],
  currentTargetWeightKg: number | null,
  unit: WeightUnit = 'kg'
): PlateauInfo {
  const sessionEvents = [...historyRows]
    .filter((h) => h.session_id !== null)
    .sort((a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime());

  let consecutiveHolds = 0;
  for (const ev of sessionEvents) {
    if (ev.outcome === 'hold') {
      consecutiveHolds += 1;
    } else {
      break;
    }
  }

  if (consecutiveHolds < 3) {
    return { isPlateau: false, consecutiveHolds, deloadWeightKg: null, suggestion: null };
  }

  const baseWeight = currentTargetWeightKg ?? sessionEvents[0]?.next_recommended_weight_kg ?? 0;
  const deloadWeightKg = baseWeight > 0 ? roundWeight(Math.round(baseWeight * 0.9 * 2) / 2) : null;
  const suggestion =
    deloadWeightKg !== null
      ? `Plateau detected (${consecutiveHolds} holds in a row). Consider a 10% deload to ${formatWeight(deloadWeightKg, unit)}, extra recovery, or swapping variation.`
      : `Plateau detected (${consecutiveHolds} holds in a row). Consider a brief deload, extra rest, or a variation swap.`;

  return {
    isPlateau: true,
    consecutiveHolds,
    deloadWeightKg,
    suggestion,
  };
}

/**
 * Generates live next-workout preview text for an exercise card while the user logs sets.
 */
export function buildLiveProgressionPreview(
  settings: Pick<
    ProgressionSettings,
    'enabled' | 'training_goal' | 'min_reps' | 'max_reps' | 'weight_increment_kg' | 'current_target_weight_kg' | 'current_target_reps' | 'manual_override' | 'manual_override_reason'
  >,
  prescribedSetsCount: number,
  sets: ActualSetRecord[],
  unit: WeightUnit
): LiveProgressionPreview {
  const goal: TrainingGoal = settings.training_goal ?? 'hypertrophy';
  const goalPreset = getTrainingGoalPreset(goal);
  const workingSets = [...sets]
    .filter((s) => !s.isWarmup)
    .sort((a, b) => a.setNumber - b.setNumber);
  const prescribedSlice = workingSets.slice(0, prescribedSetsCount);
  const completedCount = prescribedSlice.filter((s) => s.isCompleted && !s.isSkipped && s.reps > 0).length;

  const evaluation = evaluateExerciseProgression({
    enabled: settings.enabled,
    trainingGoal: goal,
    minReps: settings.min_reps,
    maxReps: settings.max_reps,
    weightIncrementKg: settings.weight_increment_kg,
    prescribedSetsCount,
    currentTargetWeightKg: settings.current_target_weight_kg,
    currentTargetReps: settings.current_target_reps,
    sets,
    unit,
  });

  const targetW = evaluation.previousTargetWeightKg;
  const targetR = evaluation.previousTargetReps;
  const isAwaitingWeight =
    (settings.current_target_weight_kg === null || settings.current_target_weight_kg === undefined) &&
    targetW === 0 &&
    !workingSets.some((s) => s.weightKg > 0);
  const currentTargetLabel = isAwaitingWeight
    ? `${prescribedSetsCount} sets × ${targetR} reps`
    : formatTargetPattern(targetW, targetR, prescribedSetsCount, unit);
  const nextIfSuccessLabel = isAwaitingWeight
    ? `${prescribedSetsCount} sets × ${Math.min(settings.max_reps, targetR + 1)} reps`
    : targetR >= settings.max_reps
    ? !goalPreset.progressLoadAutomatically
      ? currentTargetLabel
      : formatTargetPattern(roundWeight(targetW + settings.weight_increment_kg), settings.min_reps, prescribedSetsCount, unit)
    : formatTargetPattern(targetW, Math.min(settings.max_reps, targetR + 1), prescribedSetsCount, unit);
  const nextIfHoldLabel = currentTargetLabel;

  if (!settings.enabled) {
    return {
      status: 'disabled',
      currentTargetLabel,
      nextIfSuccessLabel: currentTargetLabel,
      nextIfHoldLabel: currentTargetLabel,
      headline: `Manual tracking (${currentTargetLabel})`,
      explanation: 'Auto-progression is turned off for this exercise.',
      completedCount,
      prescribedCount: prescribedSetsCount,
      evaluation,
    };
  }

  if (goal === 'maintenance') {
    return {
      status: 'hold',
      currentTargetLabel,
      nextIfSuccessLabel: currentTargetLabel,
      nextIfHoldLabel: currentTargetLabel,
      headline: `Maintain: ${currentTargetLabel}`,
      explanation: 'Maintenance / deload mode — keep load and reps controlled to recover cleanly.',
      completedCount,
      prescribedCount: prescribedSetsCount,
      evaluation,
    };
  }

  // All prescribed sets completed!
  if (completedCount === prescribedSetsCount && prescribedSlice.length >= prescribedSetsCount) {
    if (evaluation.outcome === 'weight_increase') {
      return {
        status: 'weight_up',
        currentTargetLabel,
        nextIfSuccessLabel,
        nextIfHoldLabel,
        headline: `Next: ${formatTargetPattern(evaluation.nextWeightKg, evaluation.nextReps, prescribedSetsCount, unit)}`,
        explanation: evaluation.reason,
        completedCount,
        prescribedCount: prescribedSetsCount,
        evaluation,
      };
    }
    if (evaluation.outcome === 'rep_increase') {
      return {
        status: 'rep_up',
        currentTargetLabel,
        nextIfSuccessLabel,
        nextIfHoldLabel,
        headline: `Next: ${formatTargetPattern(evaluation.nextWeightKg, evaluation.nextReps, prescribedSetsCount, unit)}`,
        explanation: evaluation.reason,
        completedCount,
        prescribedCount: prescribedSetsCount,
        evaluation,
      };
    }
    return {
      status: 'hold',
      currentTargetLabel,
      nextIfSuccessLabel,
      nextIfHoldLabel,
      headline: `Next: ${formatTargetPattern(evaluation.nextWeightKg, evaluation.nextReps, prescribedSetsCount, unit)}`,
      explanation: evaluation.reason,
      completedCount,
      prescribedCount: prescribedSetsCount,
      evaluation,
    };
  }

  // Check if any already-completed/skipped prescribed set has guaranteed a hold
  const alreadyMissed = prescribedSlice.some(
    (s) =>
      s.isSkipped ||
      (s.isCompleted && (s.weightKg + WEIGHT_EPSILON < targetW || s.reps < targetR))
  );

  if (alreadyMissed) {
    return {
      status: 'missed',
      currentTargetLabel,
      nextIfSuccessLabel,
      nextIfHoldLabel,
      headline: `Repeat: ${nextIfHoldLabel}`,
      explanation: `At least one prescribed set missed ${formatWeight(targetW, unit)} × ${targetR}. Adjust it if still lifting, or repeat this target next workout.`,
      completedCount,
      prescribedCount: prescribedSetsCount,
      evaluation,
    };
  }

  if (completedCount > 0) {
    return {
      status: 'on_track',
      currentTargetLabel,
      nextIfSuccessLabel,
      nextIfHoldLabel,
      headline: `On track for ${nextIfSuccessLabel}`,
      explanation: `${completedCount}/${prescribedSetsCount} prescribed sets hit target. Hit ${targetR} on remaining sets to advance.`,
      completedCount,
      prescribedCount: prescribedSetsCount,
      evaluation,
    };
  }

  return {
    status: 'ready',
    currentTargetLabel,
    nextIfSuccessLabel,
    nextIfHoldLabel,
    headline: isAwaitingWeight
      ? `Log weight • Aim for ${targetR} reps`
      : `Hit all ${prescribedSetsCount} → ${nextIfSuccessLabel}`,
    explanation: isAwaitingWeight
      ? `Enter your starting working weight to set your baseline target (${prescribedSetsCount} sets × ${targetR} reps).`
      : settings.manual_override
      ? `Manual target active${settings.manual_override_reason ? ` (${settings.manual_override_reason})` : ''}. If target is missed, next workout repeats ${nextIfHoldLabel}.`
      : targetR >= settings.max_reps
      ? `Hitting ${settings.max_reps} on every set unlocks +${formatWeight(settings.weight_increment_kg, unit)} and resets to ${settings.min_reps} reps.`
      : `If all sets reach ${targetR} reps, next workout advances to ${targetR + 1}. If missed, repeat ${currentTargetLabel}.`,
    completedCount,
    prescribedCount: prescribedSetsCount,
    evaluation,
  };
}
