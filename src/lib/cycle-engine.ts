import type { WorkoutDay, WorkoutTemplate } from '../types/domain';

export interface CycleState {
  orderedDays: WorkoutDay[];
  currentDay: WorkoutDay | null;
  currentIndex: number;
  nextDayAfterCurrent: WorkoutDay | null;
  cycleLength: number;
  completedBlocksLabel: string;
}

/**
 * Computes the active cycle position strictly based on completed sessions,
 * NEVER by weekday/calendar date. Supports arbitrary cycle lengths (1..N blocks)
 * and rest days seamlessly.
 */
export function resolveCycleState(
  template: WorkoutTemplate | null,
  templateDays: WorkoutDay[]
): CycleState {
  const orderedDays = [...templateDays].sort((a, b) => a.order_index - b.order_index);

  if (!template || orderedDays.length === 0) {
    return {
      orderedDays: [],
      currentDay: null,
      currentIndex: -1,
      nextDayAfterCurrent: null,
      cycleLength: 0,
      completedBlocksLabel: 'No active blocks',
    };
  }

  let currentIndex = -1;
  if (template.cycle_cursor_day_id) {
    currentIndex = orderedDays.findIndex((d) => d.id === template.cycle_cursor_day_id);
  }
  if (currentIndex === -1) {
    const safePos = ((template.cycle_position || 0) % orderedDays.length + orderedDays.length) % orderedDays.length;
    currentIndex = safePos;
  }

  const currentDay = orderedDays[currentIndex];
  const nextIndex = (currentIndex + 1) % orderedDays.length;
  const nextDayAfterCurrent = orderedDays[nextIndex] ?? null;

  return {
    orderedDays,
    currentDay,
    currentIndex,
    nextDayAfterCurrent,
    cycleLength: orderedDays.length,
    completedBlocksLabel: `Block ${currentIndex + 1} of ${orderedDays.length}`,
  };
}

/**
 * Given the day that was just completed (workout or rest), computes the next
 * training block in the active cycle wrapping around modulo cycle length.
 */
export function computeNextCycleCursor(
  templateDays: WorkoutDay[],
  completedDayId: string | null,
  fallbackIndex = 0
): { nextDayId: string | null; nextPosition: number; nextDay: WorkoutDay | null } {
  const orderedDays = [...templateDays].sort((a, b) => a.order_index - b.order_index);
  if (orderedDays.length === 0) {
    return { nextDayId: null, nextPosition: 0, nextDay: null };
  }

  let idx = completedDayId ? orderedDays.findIndex((d) => d.id === completedDayId) : -1;
  if (idx === -1) {
    idx = Math.max(0, Math.min(orderedDays.length - 1, fallbackIndex));
  }

  const nextPosition = (idx + 1) % orderedDays.length;
  const nextDay = orderedDays[nextPosition];
  return {
    nextDayId: nextDay.id,
    nextPosition,
    nextDay,
  };
}
