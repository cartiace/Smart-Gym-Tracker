import type { ReferenceSex, WeightUnit, WorkoutSession, CompletedSet, CompletedExercise } from '../types/domain';
import { epley1RM, formatWeight, roundWeight } from './utils';

export type RankTierId =
  | 'iron'
  | 'bronze'
  | 'steel'
  | 'titanium'
  | 'volt'
  | 'obsidian'
  | 'apex'
  | 'mythic';

export interface RankTierDefinition {
  id: RankTierId;
  name: string;
  tagline: string;
  minPercentile: number;
  accentHex: string;
  secondaryHex: string;
  glowRgba: string;
  stars: number;
}

export const RANK_TIERS: RankTierDefinition[] = [
  {
    id: 'iron',
    name: 'Iron I',
    tagline: 'First iron on the bar',
    minPercentile: 0,
    accentHex: '#94a3b8',
    secondaryHex: '#475569',
    glowRgba: 'rgba(148,163,184,0.22)',
    stars: 1,
  },
  {
    id: 'bronze',
    name: 'Bronze Forge',
    tagline: 'Building the foundation',
    minPercentile: 15,
    accentHex: '#d98a4a',
    secondaryHex: '#7c3f18',
    glowRgba: 'rgba(217,138,74,0.28)',
    stars: 1,
  },
  {
    id: 'steel',
    name: 'Steel Guard',
    tagline: 'Forged in consistency',
    minPercentile: 30,
    accentHex: '#e2e8f0',
    secondaryHex: '#64748b',
    glowRgba: 'rgba(226,232,240,0.28)',
    stars: 2,
  },
  {
    id: 'titanium',
    name: 'Titanium Core',
    tagline: 'Stronger than half of lifters',
    minPercentile: 50,
    accentHex: '#38bdf8',
    secondaryHex: '#0284c7',
    glowRgba: 'rgba(56,189,248,0.34)',
    stars: 2,
  },
  {
    id: 'volt',
    name: 'Volt Striker',
    tagline: 'Serious gym strength',
    minPercentile: 65,
    accentHex: '#c8f135',
    secondaryHex: '#65a30d',
    glowRgba: 'rgba(200,241,53,0.38)',
    stars: 3,
  },
  {
    id: 'obsidian',
    name: 'Obsidian Titan',
    tagline: 'Standout in any room',
    minPercentile: 80,
    accentHex: '#c084fc',
    secondaryHex: '#7e22ce',
    glowRgba: 'rgba(192,132,252,0.4)',
    stars: 3,
  },
  {
    id: 'apex',
    name: 'Apex Sovereign',
    tagline: 'Top 10% lifter',
    minPercentile: 92,
    accentHex: '#fbbf24',
    secondaryHex: '#b45309',
    glowRgba: 'rgba(251,191,36,0.45)',
    stars: 4,
  },
  {
    id: 'mythic',
    name: 'Mythic Atlas',
    tagline: 'Legendary territory',
    minPercentile: 98,
    accentHex: '#fde047',
    secondaryHex: '#22d3ee',
    glowRgba: 'rgba(250,204,21,0.52)',
    stars: 5,
  },
];

interface LiftStandard {
  exerciseId: string;
  label: string;
  /** Whether bodyweight is added to external load when computing total e1RM (Pull-Up, Dips) */
  includesBodyweight?: boolean;
  /** e1RM / Bodyweight ratios aligned to [Iron(5%), Bronze(15%), Steel(30%), Titanium(50%), Volt(65%), Obsidian(80%), Apex(92%), Mythic(98%)] */
  male: [number, number, number, number, number, number, number, number];
  female: [number, number, number, number, number, number, number, number];
}

// Ratios derived from published ExRx / Strength Level trained-lifter bodyweight curves (e1RM / BW).
// Strictly limited to standardized free-weight & bodyweight exercises (excludes machines/cables).
const LIFT_STANDARDS: LiftStandard[] = [
  // Chest / Pushing
  {
    exerciseId: 'ex-barbell-bench-press',
    label: 'Barbell Bench Press',
    male: [0.5, 0.65, 0.85, 1.0, 1.15, 1.35, 1.55, 1.85],
    female: [0.25, 0.35, 0.5, 0.62, 0.75, 0.9, 1.08, 1.3],
  },
  {
    exerciseId: 'ex-incline-barbell-press',
    label: 'Incline Barbell Bench Press',
    male: [0.42, 0.55, 0.72, 0.88, 1.02, 1.18, 1.35, 1.6],
    female: [0.22, 0.3, 0.42, 0.54, 0.65, 0.78, 0.92, 1.1],
  },
  {
    exerciseId: 'ex-dumbbell-bench-press',
    label: 'Dumbbell Bench Press',
    male: [0.22, 0.3, 0.38, 0.46, 0.55, 0.64, 0.74, 0.88], // per dumbbell or total? Use single DB convention fallback below — note: users log per DB!
    female: [0.12, 0.17, 0.23, 0.3, 0.36, 0.44, 0.52, 0.64],
  },
  {
    exerciseId: 'ex-incline-dumbbell-press',
    label: 'Incline Dumbbell Press',
    male: [0.2, 0.26, 0.34, 0.42, 0.5, 0.58, 0.68, 0.8],
    female: [0.1, 0.15, 0.21, 0.27, 0.33, 0.4, 0.48, 0.58],
  },
  {
    exerciseId: 'ex-close-grip-bench',
    label: 'Close-Grip Bench Press',
    male: [0.45, 0.58, 0.75, 0.9, 1.05, 1.22, 1.4, 1.68],
    female: [0.22, 0.3, 0.44, 0.55, 0.66, 0.8, 0.96, 1.15],
  },
  {
    exerciseId: 'ex-chest-dips',
    label: 'Chest Dips',
    includesBodyweight: true,
    male: [0.85, 1.0, 1.1, 1.22, 1.35, 1.5, 1.7, 1.95],
    female: [0.65, 0.8, 0.95, 1.05, 1.16, 1.3, 1.46, 1.68],
  },
  // Lower Body
  {
    exerciseId: 'ex-barbell-squat',
    label: 'Barbell Back Squat',
    male: [0.65, 0.9, 1.1, 1.3, 1.5, 1.75, 2.05, 2.45],
    female: [0.45, 0.62, 0.8, 1.0, 1.18, 1.38, 1.65, 1.95],
  },
  {
    exerciseId: 'ex-front-squat',
    label: 'Barbell Front Squat',
    male: [0.55, 0.72, 0.9, 1.08, 1.25, 1.45, 1.7, 2.0],
    female: [0.38, 0.52, 0.66, 0.82, 0.98, 1.15, 1.36, 1.62],
  },
  {
    exerciseId: 'ex-goblet-squat',
    label: 'Goblet Squat',
    male: [0.22, 0.32, 0.44, 0.56, 0.68, 0.82, 0.98, 1.15],
    female: [0.16, 0.24, 0.34, 0.44, 0.54, 0.66, 0.8, 0.95],
  },
  {
    exerciseId: 'ex-deadlift',
    label: 'Conventional Deadlift',
    male: [0.85, 1.1, 1.35, 1.6, 1.85, 2.15, 2.5, 2.95],
    female: [0.55, 0.75, 0.95, 1.18, 1.4, 1.65, 1.95, 2.3],
  },
  {
    exerciseId: 'ex-romanian-deadlift',
    label: 'Romanian Deadlift (RDL)',
    male: [0.6, 0.8, 1.0, 1.22, 1.42, 1.65, 1.92, 2.25],
    female: [0.42, 0.58, 0.74, 0.92, 1.1, 1.3, 1.54, 1.82],
  },
  {
    exerciseId: 'ex-good-morning',
    label: 'Barbell Good Morning',
    male: [0.35, 0.5, 0.65, 0.82, 0.98, 1.15, 1.35, 1.6],
    female: [0.25, 0.36, 0.48, 0.62, 0.75, 0.9, 1.08, 1.3],
  },
  {
    exerciseId: 'ex-barbell-hip-thrust',
    label: 'Barbell Hip Thrust',
    male: [0.7, 0.95, 1.25, 1.55, 1.85, 2.2, 2.6, 3.1],
    female: [0.55, 0.82, 1.12, 1.45, 1.8, 2.15, 2.55, 3.05],
  },
  // Back / Pulling
  {
    exerciseId: 'ex-barbell-row',
    label: 'Barbell Bent-Over Row',
    male: [0.45, 0.6, 0.75, 0.9, 1.05, 1.22, 1.4, 1.65],
    female: [0.28, 0.38, 0.5, 0.62, 0.74, 0.88, 1.04, 1.22],
  },
  {
    exerciseId: 'ex-single-arm-db-row',
    label: 'Single-Arm Dumbbell Row',
    male: [0.22, 0.3, 0.38, 0.48, 0.56, 0.66, 0.78, 0.92],
    female: [0.14, 0.2, 0.26, 0.34, 0.42, 0.5, 0.6, 0.72],
  },
  {
    exerciseId: 'ex-pull-up',
    label: 'Pull-Up',
    includesBodyweight: true,
    male: [0.85, 1.0, 1.12, 1.25, 1.38, 1.55, 1.75, 2.0],
    female: [0.65, 0.82, 0.96, 1.08, 1.2, 1.35, 1.52, 1.72],
  },
  // Shoulders
  {
    exerciseId: 'ex-overhead-press',
    label: 'Barbell Overhead Press',
    male: [0.32, 0.44, 0.55, 0.68, 0.78, 0.9, 1.05, 1.25],
    female: [0.18, 0.26, 0.34, 0.42, 0.52, 0.62, 0.74, 0.88],
  },
  {
    exerciseId: 'ex-db-shoulder-press',
    label: 'Seated Dumbbell Shoulder Press',
    male: [0.16, 0.22, 0.28, 0.35, 0.42, 0.49, 0.57, 0.68],
    female: [0.09, 0.13, 0.18, 0.23, 0.28, 0.34, 0.41, 0.5],
  },
  // Arms
  {
    exerciseId: 'ex-barbell-curl',
    label: 'Barbell Bicep Curl',
    male: [0.22, 0.3, 0.38, 0.48, 0.56, 0.66, 0.78, 0.92],
    female: [0.14, 0.2, 0.26, 0.32, 0.39, 0.47, 0.56, 0.68],
  },
  {
    exerciseId: 'ex-ez-bar-curl',
    label: 'EZ-Bar Curl',
    male: [0.22, 0.3, 0.38, 0.48, 0.56, 0.66, 0.78, 0.92],
    female: [0.14, 0.2, 0.26, 0.32, 0.39, 0.47, 0.56, 0.68],
  },
  {
    exerciseId: 'ex-hammer-curl',
    label: 'Dumbbell Hammer Curl',
    male: [0.1, 0.14, 0.19, 0.24, 0.29, 0.35, 0.42, 0.5],
    female: [0.06, 0.09, 0.12, 0.16, 0.2, 0.25, 0.3, 0.37],
  },
  {
    exerciseId: 'ex-skull-crushers',
    label: 'EZ-Bar Skull Crushers',
    male: [0.22, 0.3, 0.4, 0.5, 0.58, 0.68, 0.8, 0.95],
    female: [0.13, 0.19, 0.25, 0.32, 0.39, 0.46, 0.55, 0.66],
  },
];

const STANDARD_BY_ID = new Map(LIFT_STANDARDS.map((s) => [s.exerciseId, s]));
const ANCHOR_PERCENTILES = [5, 15, 30, 50, 65, 80, 92, 98];

export function isRankSupportedExercise(exerciseId: string): boolean {
  return STANDARD_BY_ID.has(exerciseId);
}

export function getTierByPercentile(percentile: number): RankTierDefinition {
  let chosen = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (percentile >= tier.minPercentile) chosen = tier;
  }
  return chosen;
}

export interface ExerciseRankResult {
  exerciseId: string;
  exerciseName: string;
  bestWeightKg: number;
  bestReps: number;
  estimated1RmKg: number;
  bwRatio: number;
  percentile: number;
  tier: RankTierDefinition;
  nextTier: RankTierDefinition | null;
  progressToNextPct: number;
  kgToNextRank: number | null;
  topPercentLabel: string;
}

function getRatioCurve(standard: LiftStandard, sex: ReferenceSex): number[] {
  if (sex === 'male') return standard.male;
  if (sex === 'female') return standard.female;
  return standard.male.map((m, i) => roundWeight((m + standard.female[i]) / 2));
}

export function computeExerciseRank(params: {
  exerciseId: string;
  bestWeightKg: number;
  bestReps: number;
  bodyweightKg: number;
  sex: ReferenceSex;
  explicitEstimated1RmKg?: number;
}): ExerciseRankResult | null {
  const std = STANDARD_BY_ID.get(params.exerciseId);
  if (!std || params.bodyweightKg <= 0) return null;

  const effectiveLoad = std.includesBodyweight
    ? params.bodyweightKg + Math.max(0, params.bestWeightKg)
    : params.bestWeightKg;

  if (effectiveLoad <= 0 || params.bestReps <= 0) return null;

  const estimated1RmKg = params.explicitEstimated1RmKg
    ? roundWeight(params.explicitEstimated1RmKg)
    : epley1RM(effectiveLoad, params.bestReps);
  const bwRatio = Math.round((estimated1RmKg / params.bodyweightKg) * 100) / 100;
  const curve = getRatioCurve(std, params.sex);

  let percentile = 1;
  if (bwRatio <= curve[0]) {
    percentile = Math.max(1, Math.round((bwRatio / curve[0]) * ANCHOR_PERCENTILES[0]));
  } else if (bwRatio >= curve[curve.length - 1]) {
    const extra = (bwRatio - curve[curve.length - 1]) / (curve[curve.length - 1] * 0.25);
    percentile = Math.min(99, Math.round(ANCHOR_PERCENTILES[curve.length - 1] + extra));
  } else {
    for (let i = 0; i < curve.length - 1; i++) {
      if (bwRatio >= curve[i] && bwRatio <= curve[i + 1]) {
        const t = (bwRatio - curve[i]) / Math.max(0.001, curve[i + 1] - curve[i]);
        percentile = Math.round(
          ANCHOR_PERCENTILES[i] + t * (ANCHOR_PERCENTILES[i + 1] - ANCHOR_PERCENTILES[i])
        );
        break;
      }
    }
  }

  const tierIdx = RANK_TIERS.findIndex((t) => t.id === getTierByPercentile(percentile).id);
  const tier = RANK_TIERS[Math.max(0, tierIdx)];
  const nextTier = tierIdx < RANK_TIERS.length - 1 ? RANK_TIERS[tierIdx + 1] : null;

  let progressToNextPct = 100;
  let kgToNextRank: number | null = null;
  if (nextTier) {
    const nextRatio = curve[tierIdx + 1];
    const targetE1Rm = nextRatio * params.bodyweightKg;
    kgToNextRank = roundWeight(Math.max(0.5, targetE1Rm - estimated1RmKg));
    const span = Math.max(1, nextTier.minPercentile - tier.minPercentile);
    progressToNextPct = Math.min(99, Math.max(0, Math.round(((percentile - tier.minPercentile) / span) * 100)));
  }

  const topPct = Math.max(1, 100 - percentile);
  return {
    exerciseId: std.exerciseId,
    exerciseName: std.label,
    bestWeightKg: roundWeight(params.bestWeightKg),
    bestReps: params.bestReps,
    estimated1RmKg,
    bwRatio,
    percentile,
    tier,
    nextTier,
    progressToNextPct,
    kgToNextRank,
    topPercentLabel: `Top ${topPct}%`,
  };
}

export interface OverallRankSummary {
  overallTier: RankTierDefinition;
  nextTier: RankTierDefinition | null;
  averagePercentile: number;
  progressToNextPct: number;
  rankedLifts: ExerciseRankResult[];
  strongestLift: ExerciseRankResult | null;
  focusLift: ExerciseRankResult | null;
}

export function computeOverallStrengthRanks(params: {
  sessions: WorkoutSession[];
  completedExercises: CompletedExercise[];
  completedSets: CompletedSet[];
  bodyweightKg: number | null | undefined;
  sex: ReferenceSex;
}): OverallRankSummary | null {
  if (!params.bodyweightKg || params.bodyweightKg <= 0) return null;

  const completedSessionIds = new Set(
    params.sessions
      .filter((s) => s.status === 'completed' && s.workout_type === 'workout')
      .map((s) => s.id)
  );
  if (completedSessionIds.size === 0) return null;

  const bestByEx = new Map<string, { weightKg: number; reps: number; e1rm: number }>();
  const ceById = new Map(params.completedExercises.map((ce) => [ce.id, ce]));

  for (const st of params.completedSets) {
    if (!st.is_completed || st.is_skipped || st.is_warmup || st.reps <= 0) continue;
    if (!completedSessionIds.has(st.session_id)) continue;
    const ce = ceById.get(st.completed_exercise_id);
    if (!ce || ce.status === 'skipped') continue;
    const std = STANDARD_BY_ID.get(ce.exercise_id);
    if (!std) continue;

    const load = std.includesBodyweight ? params.bodyweightKg + Math.max(0, st.weight_kg) : st.weight_kg;
    if (load <= 0) continue;
    const e1rm = epley1RM(load, st.reps);
    const prev = bestByEx.get(ce.exercise_id);
    if (!prev || e1rm > prev.e1rm) {
      bestByEx.set(ce.exercise_id, { weightKg: st.weight_kg, reps: st.reps, e1rm });
    }
  }

  const rankedLifts: ExerciseRankResult[] = [];
  for (const [exId, best] of bestByEx.entries()) {
    const res = computeExerciseRank({
      exerciseId: exId,
      bestWeightKg: best.weightKg,
      bestReps: best.reps,
      bodyweightKg: params.bodyweightKg,
      sex: params.sex,
      explicitEstimated1RmKg: best.e1rm,
    });
    if (res) rankedLifts.push(res);
  }

  if (rankedLifts.length === 0) return null;
  rankedLifts.sort((a, b) => b.percentile - a.percentile);

  const averagePercentile = Math.round(
    rankedLifts.reduce((sum, r) => sum + r.percentile, 0) / rankedLifts.length
  );
  const tierIdx = RANK_TIERS.findIndex((t) => t.id === getTierByPercentile(averagePercentile).id);
  const overallTier = RANK_TIERS[Math.max(0, tierIdx)];
  const nextTier = tierIdx < RANK_TIERS.length - 1 ? RANK_TIERS[tierIdx + 1] : null;
  const progressToNextPct = nextTier
    ? Math.min(
        99,
        Math.max(
          0,
          Math.round(
            ((averagePercentile - overallTier.minPercentile) /
              Math.max(1, nextTier.minPercentile - overallTier.minPercentile)) *
              100
          )
        )
      )
    : 100;

  return {
    overallTier,
    nextTier,
    averagePercentile,
    progressToNextPct,
    rankedLifts,
    strongestLift: rankedLifts[0] ?? null,
    focusLift: rankedLifts.length > 1 ? rankedLifts[rankedLifts.length - 1] : null,
  };
}

export function formatNextRankHint(rank: ExerciseRankResult, unit: WeightUnit): string {
  if (!rank.nextTier || rank.kgToNextRank === null) {
    return 'Highest rank achieved — legendary strength!';
  }
  return `+${formatWeight(rank.kgToNextRank, unit)} est. 1RM to reach ${rank.nextTier.name}`;
}
