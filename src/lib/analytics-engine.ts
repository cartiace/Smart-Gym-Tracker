import type {
  CompletedExercise,
  CompletedSet,
  Exercise,
  ExerciseAnalyticsSummary,
  PerformanceStatus,
  PersonalRecord,
  SmartInsight,
  WeightUnit,
  WorkoutSession,
} from '../types/domain';
import {
  epley1RM,
  formatShortDate,
  formatWeight,
  getStartOfWeek,
  getWeekKey,
  roundWeight,
} from './utils';

export interface SessionDataBundle {
  sessions: WorkoutSession[];
  completedExercises: CompletedExercise[];
  completedSets: CompletedSet[];
  personalRecords: PersonalRecord[];
  exercises: Exercise[];
}

export interface DetectedPRCandidate {
  gym_id: string;
  exercise_id: string;
  exercise_name: string;
  completed_set_id: string | null;
  record_type: PersonalRecord['record_type'];
  value: number;
  weight_kg: number | null;
  reps: number | null;
}

/**
 * Evaluates new personal records strictly from valid completed non-warmup sets
 * against existing historical PR records scoped by (gym_id, exercise_id).
 * Dumbbell & Barbell use gym_id = '__shared__' so they share PRs across all gyms.
 */
export function detectNewPersonalRecords(
  existingPrs: PersonalRecord[],
  sessionExercises: Array<{
    gym_id?: string;
    exercise_id: string;
    exercise_name_snapshot: string;
    sets: CompletedSet[];
  }>
): DetectedPRCandidate[] {
  const bestByKey = new Map<string, number>();
  for (const pr of existingPrs) {
    const scope = pr.gym_id ?? '__shared__';
    const key = `${scope}:${pr.exercise_id}:${pr.record_type}`;
    const prev = bestByKey.get(key) ?? -Infinity;
    if (pr.value > prev) bestByKey.set(key, pr.value);
  }

  const newCandidates: DetectedPRCandidate[] = [];

  for (const ex of sessionExercises) {
    const scope = ex.gym_id ?? '__shared__';
    const validSets = ex.sets.filter((s) => s.is_completed && !s.is_skipped && !s.is_warmup && s.reps > 0);
    if (validSets.length === 0) continue;

    // 1. Max weight lifted (single set)
    let bestWeightSet: CompletedSet | null = null;
    for (const s of validSets) {
      if (!bestWeightSet || s.weight_kg > bestWeightSet.weight_kg || (s.weight_kg === bestWeightSet.weight_kg && s.reps > bestWeightSet.reps)) {
        bestWeightSet = s;
      }
    }
    if (bestWeightSet && bestWeightSet.weight_kg > 0) {
      const k = `${scope}:${ex.exercise_id}:max_weight`;
      if (bestWeightSet.weight_kg > (bestByKey.get(k) ?? -Infinity)) {
        bestByKey.set(k, bestWeightSet.weight_kg);
        newCandidates.push({
          gym_id: scope,
          exercise_id: ex.exercise_id,
          exercise_name: ex.exercise_name_snapshot,
          completed_set_id: bestWeightSet.id,
          record_type: 'max_weight',
          value: roundWeight(bestWeightSet.weight_kg),
          weight_kg: roundWeight(bestWeightSet.weight_kg),
          reps: bestWeightSet.reps,
        });
      }
    }

    // 2. Max reps achieved (single set)
    let bestRepSet: CompletedSet | null = null;
    for (const s of validSets) {
      if (!bestRepSet || s.reps > bestRepSet.reps || (s.reps === bestRepSet.reps && s.weight_kg > bestRepSet.weight_kg)) {
        bestRepSet = s;
      }
    }
    if (bestRepSet) {
      const k = `${scope}:${ex.exercise_id}:max_reps`;
      if (bestRepSet.reps > (bestByKey.get(k) ?? -Infinity)) {
        bestByKey.set(k, bestRepSet.reps);
        newCandidates.push({
          gym_id: scope,
          exercise_id: ex.exercise_id,
          exercise_name: ex.exercise_name_snapshot,
          completed_set_id: bestRepSet.id,
          record_type: 'max_reps',
          value: bestRepSet.reps,
          weight_kg: roundWeight(bestRepSet.weight_kg),
          reps: bestRepSet.reps,
        });
      }
    }

    // 3. Estimated 1RM (Epley formula)
    let best1RmSet: CompletedSet | null = null;
    let best1RmVal = 0;
    for (const s of validSets) {
      const est = epley1RM(s.weight_kg, s.reps);
      if (est > best1RmVal) {
        best1RmVal = est;
        best1RmSet = s;
      }
    }
    if (best1RmSet && best1RmVal > 0) {
      const k = `${scope}:${ex.exercise_id}:estimated_1rm`;
      if (best1RmVal > (bestByKey.get(k) ?? -Infinity) + 0.01) {
        bestByKey.set(k, best1RmVal);
        newCandidates.push({
          gym_id: scope,
          exercise_id: ex.exercise_id,
          exercise_name: ex.exercise_name_snapshot,
          completed_set_id: best1RmSet.id,
          record_type: 'estimated_1rm',
          value: roundWeight(best1RmVal),
          weight_kg: roundWeight(best1RmSet.weight_kg),
          reps: best1RmSet.reps,
        });
      }
    }

    // 4. Max total exercise session volume
    const totalVolume = roundWeight(validSets.reduce((acc, s) => acc + s.weight_kg * s.reps, 0));
    if (totalVolume > 0) {
      const k = `${scope}:${ex.exercise_id}:max_volume`;
      if (totalVolume > (bestByKey.get(k) ?? -Infinity) + 0.01) {
        bestByKey.set(k, totalVolume);
        newCandidates.push({
          gym_id: scope,
          exercise_id: ex.exercise_id,
          exercise_name: ex.exercise_name_snapshot,
          completed_set_id: null,
          record_type: 'max_volume',
          value: totalVolume,
          weight_kg: null,
          reps: null,
        });
      }
    }
  }

  return newCandidates;
}

export function filterSessionsByDateRange(
  sessions: WorkoutSession[],
  rangeDays: number | 'all'
): WorkoutSession[] {
  const completed = sessions.filter((s) => s.status === 'completed' && s.completed_at);
  if (rangeDays === 'all') return completed;
  const cutoff = Date.now() - rangeDays * 86_400_000;
  return completed.filter((s) => new Date(s.completed_at!).getTime() >= cutoff);
}

export function computeExerciseSummaries(
  bundle: SessionDataBundle,
  rangeDays: number | 'all' = 'all'
): ExerciseAnalyticsSummary[] {
  const completedSessions = filterSessionsByDateRange(bundle.sessions, rangeDays)
    .filter((s) => s.workout_type === 'workout')
    .sort((a, b) => new Date(a.completed_at!).getTime() - new Date(b.completed_at!).getTime());

  const sessionMap = new Map(completedSessions.map((s) => [s.id, s]));
  const exerciseMap = new Map(bundle.exercises.map((e) => [e.id, e]));
  const setsByCe = new Map<string, CompletedSet[]>();

  for (const s of bundle.completedSets) {
    if (!s.is_completed || s.is_skipped || s.is_warmup || s.reps <= 0) continue;
    const arr = setsByCe.get(s.completed_exercise_id) ?? [];
    arr.push(s);
    setsByCe.set(s.completed_exercise_id, arr);
  }

  // Group completed exercises by exercise_id
  const byExercise = new Map<
    string,
    Array<{
      session: WorkoutSession;
      ce: CompletedExercise;
      sets: CompletedSet[];
    }>
  >();

  for (const ce of bundle.completedExercises) {
    const session = sessionMap.get(ce.session_id);
    if (!session || ce.status === 'skipped') continue;
    const validSets = (setsByCe.get(ce.id) ?? []).sort((a, b) => a.set_number - b.set_number);
    if (validSets.length === 0) continue;
    const arr = byExercise.get(ce.exercise_id) ?? [];
    arr.push({ session, ce, sets: validSets });
    byExercise.set(ce.exercise_id, arr);
  }

  // Track recent PRs (within last session)
  const latestSessionId = completedSessions[completedSessions.length - 1]?.id ?? null;
  const recentPrExercises = new Set(
    bundle.personalRecords
      .filter((p) => latestSessionId && p.session_id === latestSessionId)
      .map((p) => p.exercise_id)
  );

  const summaries: ExerciseAnalyticsSummary[] = [];

  for (const [exerciseId, entries] of byExercise.entries()) {
    entries.sort((a, b) => new Date(a.session.completed_at!).getTime() - new Date(b.session.completed_at!).getTime());

    const points = entries.map(({ session, sets }) => {
      const maxWeightKg = Math.max(...sets.map((s) => s.weight_kg));
      const workingWeightKg = sets[0].weight_kg;
      const totalReps = sets.reduce((sum, s) => sum + s.reps, 0);
      const avgReps = Math.round((totalReps / sets.length) * 10) / 10;
      const volumeKg = roundWeight(sets.reduce((sum, s) => sum + s.weight_kg * s.reps, 0));
      const estimated1RmKg = Math.max(...sets.map((s) => epley1RM(s.weight_kg, s.reps)));
      const setsDisplay = sets.map((s) => `${s.reps}`).join('/');
      return {
        date: session.completed_at!,
        label: formatShortDate(session.completed_at!),
        sessionId: session.id,
        maxWeightKg: roundWeight(maxWeightKg),
        workingWeightKg: roundWeight(workingWeightKg),
        totalReps,
        avgReps,
        volumeKg,
        estimated1RmKg: roundWeight(estimated1RmKg),
        setsDisplay,
      };
    });

    const latest = points[points.length - 1];
    const first = points[0];
    const prev = points.length >= 2 ? points[points.length - 2] : null;
    const latestWeightKg = latest.maxWeightKg;
    const firstWeightKg = first.maxWeightKg;
    const weightDeltaKg = roundWeight(latestWeightKg - firstWeightKg);
    const repsDeltaLast = prev ? latest.totalReps - prev.totalReps : 0;
    const bestWeightKg = Math.max(...points.map((p) => p.maxWeightKg));
    const bestReps = Math.max(...entries.flatMap((e) => e.sets.map((s) => s.reps)));
    const bestEstimated1RmKg = Math.max(...points.map((p) => p.estimated1RmKg));
    const totalVolumeKg = roundWeight(points.reduce((sum, p) => sum + p.volumeKg, 0));

    let status: PerformanceStatus = 'insufficient_data';
    if (recentPrExercises.has(exerciseId) && points.length >= 2) {
      status = 'new_pr';
    } else if (points.length >= 2) {
      const compareRef = points[points.length - 2];
      if (
        latest.maxWeightKg > compareRef.maxWeightKg ||
        (latest.maxWeightKg === compareRef.maxWeightKg && latest.totalReps > compareRef.totalReps) ||
        latest.estimated1RmKg > compareRef.estimated1RmKg + 0.25
      ) {
        status = 'improving';
      } else if (
        latest.maxWeightKg < compareRef.maxWeightKg ||
        (latest.maxWeightKg === compareRef.maxWeightKg && latest.totalReps < compareRef.totalReps)
      ) {
        status = 'declining';
      } else {
        status = 'maintaining';
      }
    }

    const exMeta = exerciseMap.get(exerciseId);
    const sampleCe = entries[entries.length - 1].ce;

    summaries.push({
      exerciseId,
      exerciseName: exMeta?.name ?? sampleCe.exercise_name_snapshot,
      muscleGroup: exMeta?.primary_muscle_group ?? sampleCe.primary_muscle_group_snapshot,
      sessionCount: points.length,
      status,
      latestWeightKg,
      firstWeightKg,
      latestVolumeKg: latest.volumeKg,
      bestWeightKg,
      bestReps,
      bestEstimated1RmKg,
      totalVolumeKg,
      weightDeltaKg,
      repsDeltaLast,
      points,
    });
  }

  return summaries.sort((a, b) => b.sessionCount - a.sessionCount || b.totalVolumeKg - a.totalVolumeKg);
}

export function computeWeeklyVolumeSeries(
  sessions: WorkoutSession[],
  weeksCount = 8
): Array<{ weekKey: string; label: string; volumeKg: number; workouts: number; sets: number }> {
  const completed = sessions.filter(
    (s) => s.status === 'completed' && s.completed_at && s.workout_type === 'workout'
  );
  const buckets = new Map<string, { volumeKg: number; workouts: number; sets: number }>();

  for (const s of completed) {
    const key = getWeekKey(s.completed_at!);
    const curr = buckets.get(key) ?? { volumeKg: 0, workouts: 0, sets: 0 };
    curr.volumeKg += s.total_volume_kg;
    curr.workouts += 1;
    curr.sets += s.total_sets_completed;
    buckets.set(key, curr);
  }

  const nowWeekStart = getStartOfWeek(new Date());
  const series = [];
  for (let i = weeksCount - 1; i >= 0; i--) {
    const d = new Date(nowWeekStart);
    d.setDate(d.getDate() - i * 7);
    const key = d.toISOString().slice(0, 10);
    const data = buckets.get(key) ?? { volumeKg: 0, workouts: 0, sets: 0 };
    series.push({
      weekKey: key,
      label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      volumeKg: roundWeight(data.volumeKg),
      workouts: data.workouts,
      sets: data.sets,
    });
  }
  return series;
}

export function computeMonthlyConsistency(
  sessions: WorkoutSession[],
  monthsCount = 6
): Array<{ monthKey: string; label: string; workouts: number; restDaysLogged: number }> {
  const completed = sessions.filter((s) => s.status === 'completed' && s.completed_at);
  const buckets = new Map<string, { workouts: number; restDaysLogged: number }>();

  for (const s of completed) {
    const d = new Date(s.completed_at!);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const curr = buckets.get(key) ?? { workouts: 0, restDaysLogged: 0 };
    if (s.workout_type === 'rest') curr.restDaysLogged += 1;
    else curr.workouts += 1;
    buckets.set(key, curr);
  }

  const now = new Date();
  const res = [];
  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const data = buckets.get(key) ?? { workouts: 0, restDaysLogged: 0 };
    res.push({
      monthKey: key,
      label: d.toLocaleDateString(undefined, { month: 'short' }),
      workouts: data.workouts,
      restDaysLogged: data.restDaysLogged,
    });
  }
  return res;
}

export function computeWorkoutStreak(
  sessions: WorkoutSession[],
  defaultRestWeekdays: number[] = []
): number {
  const active = sessions
    .filter(
      (s) =>
        s.status === 'completed' &&
        s.completed_at &&
        (s.workout_type === 'workout' || s.workout_type === 'rest')
    )
    .sort((a, b) => new Date(b.completed_at!).getTime() - new Date(a.completed_at!).getTime());

  if (active.length === 0) return 0;

  // Map local calendar day key -> whether a workout or rest day was logged
  const dayKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const dayMap = new Map<string, { hasWorkout: boolean; hasRest: boolean; ms: number }>();
  for (const s of active) {
    const d = new Date(s.completed_at!);
    const k = dayKey(d);
    const ms = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const entry = dayMap.get(k) ?? { hasWorkout: false, hasRest: false, ms };
    if (s.workout_type === 'workout') entry.hasWorkout = true;
    else entry.hasRest = true;
    dayMap.set(k, entry);
  }

  // When user configured explicit default rest weekdays (e.g. Sat=6, Sun=0),
  // walk back day-by-day bridging configured rest weekdays AND manually logged rest days.
  // Bonus workouts completed ON a default rest day count toward the streak!
  if (defaultRestWeekdays.length > 0) {
    const restSet = new Set(defaultRestWeekdays);
    const earliestMs = Math.min(...Array.from(dayMap.values()).map((v) => v.ms));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayKey = dayKey(today);

    // If today has neither a workout nor logged rest yet, start from yesterday
    // so the streak stays alive during the day before lifting.
    let cursor = new Date(today);
    if (!dayMap.has(todayKey)) {
      cursor.setDate(cursor.getDate() - 1);
    }

    let streakWorkouts = 0;
    let safety = 0;
    while (cursor.getTime() >= earliestMs && safety < 3660) {
      safety += 1;
      const k = dayKey(cursor);
      const entry = dayMap.get(k);
      if (entry?.hasWorkout) {
        streakWorkouts += 1;
      } else if (entry?.hasRest || restSet.has(cursor.getDay())) {
        // Scheduled default rest day or logged rest day bridges streak cleanly
      } else {
        break;
      }
      cursor.setDate(cursor.getDate() - 1);
    }
    return streakWorkouts;
  }

  // Legacy fallback (no default rest weekdays configured): bridge up to 2 consecutive off-days
  const uniqueDays = Array.from(dayMap.values())
    .map((v) => v.ms)
    .sort((a, b) => b - a);
  const byMs = new Map(Array.from(dayMap.values()).map((v) => [v.ms, v]));

  const today = new Date();
  const todayMs = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const diffFromToday = Math.round((todayMs - uniqueDays[0]) / 86_400_000);
  if (diffFromToday > 3) return 0;

  let streakWorkouts = byMs.get(uniqueDays[0])?.hasWorkout ? 1 : 0;
  for (let i = 1; i < uniqueDays.length; i++) {
    const gapDays = Math.round((uniqueDays[i - 1] - uniqueDays[i]) / 86_400_000);
    if (gapDays <= 3) {
      if (byMs.get(uniqueDays[i])?.hasWorkout) {
        streakWorkouts += 1;
      }
    } else {
      break;
    }
  }
  return streakWorkouts;
}

export function computeWeeklyStats(sessions: WorkoutSession[]): {
  workoutsThisWeek: number;
  setsThisWeek: number;
  volumeThisWeekKg: number;
  prevWeekVolumeKg: number;
  volumeChangePct: number | null;
} {
  const thisWeekStart = getStartOfWeek(new Date()).getTime();
  const prevWeekStart = thisWeekStart - 7 * 86_400_000;

  let workoutsThisWeek = 0;
  let setsThisWeek = 0;
  let volumeThisWeekKg = 0;
  let prevWeekVolumeKg = 0;

  for (const s of sessions) {
    if (s.status !== 'completed' || !s.completed_at || s.workout_type !== 'workout') continue;
    const t = new Date(s.completed_at).getTime();
    if (t >= thisWeekStart) {
      workoutsThisWeek += 1;
      setsThisWeek += s.total_sets_completed;
      volumeThisWeekKg += s.total_volume_kg;
    } else if (t >= prevWeekStart && t < thisWeekStart) {
      prevWeekVolumeKg += s.total_volume_kg;
    }
  }

  const volumeChangePct =
    prevWeekVolumeKg > 0
      ? Math.round(((volumeThisWeekKg - prevWeekVolumeKg) / prevWeekVolumeKg) * 100)
      : null;

  return {
    workoutsThisWeek,
    setsThisWeek,
    volumeThisWeekKg: roundWeight(volumeThisWeekKg),
    prevWeekVolumeKg: roundWeight(prevWeekVolumeKg),
    volumeChangePct,
  };
}

/**
 * Generates strictly data-backed insights from real recorded sessions.
 * Never fabricates statistics.
 */
export function generateSmartInsights(
  bundle: SessionDataBundle,
  unit: WeightUnit
): SmartInsight[] {
  const insights: SmartInsight[] = [];
  const completedWorkouts = bundle.sessions
    .filter((s) => s.status === 'completed' && s.completed_at && s.workout_type === 'workout')
    .sort((a, b) => new Date(b.completed_at!).getTime() - new Date(a.completed_at!).getTime());

  if (completedWorkouts.length === 0) return insights;

  const summaries = computeExerciseSummaries(bundle, 'all');
  const weekly = computeWeeklyStats(bundle.sessions);

  // 1. Weekly volume comparison (only when previous week has recorded data!)
  if (weekly.volumeChangePct !== null && weekly.volumeThisWeekKg > 0) {
    const dir = weekly.volumeChangePct >= 0 ? 'increased' : 'decreased';
    insights.push({
      id: 'weekly-volume',
      type: 'volume',
      title: weekly.volumeChangePct >= 0 ? 'Weekly volume rising' : 'Weekly volume lower',
      message: `Your weekly training volume ${dir} by ${Math.abs(weekly.volumeChangePct)}% compared with last week.`,
      metric: `${weekly.volumeChangePct >= 0 ? '+' : ''}${weekly.volumeChangePct}%`,
    });
  }

  // 2. Strength improvements (exercises whose max weight grew across sessions)
  for (const s of summaries) {
    if (s.sessionCount >= 2 && s.weightDeltaKg > 0) {
      insights.push({
        id: `improved-${s.exerciseId}`,
        type: 'improvement',
        title: `${s.exerciseName} improving`,
        message: `Your ${s.exerciseName.toLowerCase()} improved from ${formatWeight(s.firstWeightKg, unit)} to ${formatWeight(s.latestWeightKg, unit)} across ${s.sessionCount} sessions.`,
        exerciseId: s.exerciseId,
        metric: `+${formatWeight(s.weightDeltaKg, unit)}`,
      });
      if (insights.filter((i) => i.type === 'improvement').length >= 2) break;
    }
  }

  // 3. Rep improvements vs previous workout
  for (const s of summaries) {
    if (s.sessionCount >= 2 && s.repsDeltaLast > 0) {
      insights.push({
        id: `reps-${s.exerciseId}`,
        type: 'improvement',
        title: 'More reps achieved',
        message: `You completed ${s.repsDeltaLast} additional rep${s.repsDeltaLast === 1 ? '' : 's'} on ${s.exerciseName} compared with your previous workout.`,
        exerciseId: s.exerciseId,
        metric: `+${s.repsDeltaLast} reps`,
      });
      break;
    }
  }

  // 4. Possible plateau detection (3+ recent sessions identical top weight & total reps)
  for (const s of summaries) {
    if (s.points.length >= 3) {
      const last3 = s.points.slice(-3);
      const sameWeight = last3.every((p) => p.maxWeightKg === last3[0].maxWeightKg);
      const sameReps = last3.every((p) => p.totalReps === last3[0].totalReps);
      if (sameWeight && sameReps) {
        insights.push({
          id: `plateau-${s.exerciseId}`,
          type: 'plateau',
          title: `Possible plateau on ${s.exerciseName}`,
          message: `Your ${s.exerciseName.toLowerCase()} performance has remained consistent at ${formatWeight(last3[0].maxWeightKg, unit)} (${last3[0].setsDisplay} reps) over your last 3 sessions.`,
          exerciseId: s.exerciseId,
        });
        break;
      }
    }
  }

  // 5. Declining performance alert
  for (const s of summaries) {
    if (s.status === 'declining' && s.sessionCount >= 2) {
      const prev = s.points[s.points.length - 2];
      const curr = s.points[s.points.length - 1];
      insights.push({
        id: `decline-${s.exerciseId}`,
        type: 'decline',
        title: `Slight dip on ${s.exerciseName}`,
        message: `${s.exerciseName} moved from ${formatWeight(prev.maxWeightKg, unit)} (${prev.totalReps} reps) to ${formatWeight(curr.maxWeightKg, unit)} (${curr.totalReps} reps). Consider recovery or repeating the target.`,
        exerciseId: s.exerciseId,
      });
      break;
    }
  }

  // 6. Recent PR insight
  if (bundle.personalRecords.length > 0) {
    const latestSession = completedWorkouts[0];
    const recentPrs = bundle.personalRecords.filter((p) => p.session_id === latestSession.id);
    if (recentPrs.length > 0) {
      const exMap = new Map(bundle.exercises.map((e) => [e.id, e.name]));
      const exName = exMap.get(recentPrs[0].exercise_id) ?? 'an exercise';
      insights.push({
        id: 'latest-pr',
        type: 'pr',
        title: 'New personal record',
        message: `You set ${recentPrs.length} new personal record${recentPrs.length === 1 ? '' : 's'} in your last workout, including ${exName}.`,
        exerciseId: recentPrs[0].exercise_id,
        metric: `${recentPrs.length} PR`,
      });
    }
  }

  // 7. Consistency summary (when >= 3 workouts recorded)
  if (completedWorkouts.length >= 3) {
    const last14Workouts = completedWorkouts.filter(
      (s) => Date.now() - new Date(s.completed_at!).getTime() <= 14 * 86_400_000
    ).length;
    const last14Rest = bundle.sessions.filter(
      (s) =>
        s.status === 'completed' &&
        s.completed_at &&
        s.workout_type === 'rest' &&
        Date.now() - new Date(s.completed_at).getTime() <= 14 * 86_400_000
    ).length;
    if (last14Workouts > 0) {
      insights.push({
        id: 'consistency',
        type: 'consistency',
        title: 'Training consistency',
        message:
          last14Rest > 0
            ? `You logged ${last14Workouts} workout${last14Workouts === 1 ? '' : 's'} and ${last14Rest} rest day${last14Rest === 1 ? '' : 's'} in the past 14 days.`
            : `You logged ${last14Workouts} completed workout${last14Workouts === 1 ? '' : 's'} in the past 14 days.`,
        metric: `${last14Workouts} sessions`,
      });
    }
  }

  return insights.slice(0, 6);
}
