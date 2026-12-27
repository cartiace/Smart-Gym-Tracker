import { describe, it, expect } from 'vitest';
import { computeNextCycleCursor, resolveCycleState } from '../lib/cycle-engine';
import type { WorkoutDay, WorkoutTemplate } from '../types/domain';

function makeTemplate(overrides?: Partial<WorkoutTemplate>): WorkoutTemplate {
  return {
    id: 'tpl-1',
    user_id: 'u-1',
    name: 'PPLUL',
    description: '',
    is_active: true,
    cycle_cursor_day_id: 'd1',
    cycle_position: 0,
    archived_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeDays(names: Array<{ id: string; name: string; type?: 'workout' | 'rest' }>): WorkoutDay[] {
  return names.map((item, idx) => ({
    id: item.id,
    user_id: 'u-1',
    template_id: 'tpl-1',
    name: item.name,
    day_type: item.type ?? 'workout',
    order_index: idx,
    color_accent: null,
    notes: '',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  }));
}

describe('Session-Based Cycle Engine', () => {
  it('wraps around a 5-block PPLUL split regardless of calendar weekdays', () => {
    const days = makeDays([
      { id: 'd1', name: 'Push' },
      { id: 'd2', name: 'Pull' },
      { id: 'd3', name: 'Legs' },
      { id: 'd4', name: 'Upper' },
      { id: 'd5', name: 'Lower' },
    ]);

    const afterLower = computeNextCycleCursor(days, 'd5');
    expect(afterLower.nextDay?.name).toBe('Push');
    expect(afterLower.nextPosition).toBe(0);

    const afterPush = computeNextCycleCursor(days, 'd1');
    expect(afterPush.nextDay?.name).toBe('Pull');
    expect(afterPush.nextPosition).toBe(1);
  });

  it('handles 4-block PPL+Arms and 7-block cycle with Rest days seamlessly', () => {
    const fourDays = makeDays([
      { id: 'a1', name: 'Push' },
      { id: 'a2', name: 'Pull' },
      { id: 'a3', name: 'Legs' },
      { id: 'a4', name: 'Arms + Core' },
    ]);
    expect(computeNextCycleCursor(fourDays, 'a4').nextDay?.name).toBe('Push');

    const sevenWithRest = makeDays([
      { id: 'c1', name: 'Push' },
      { id: 'c2', name: 'Pull' },
      { id: 'c3', name: 'Legs' },
      { id: 'c4', name: 'Rest', type: 'rest' },
      { id: 'c5', name: 'Upper' },
      { id: 'c6', name: 'Lower' },
      { id: 'c7', name: 'Arms + Core' },
    ]);
    expect(computeNextCycleCursor(sevenWithRest, 'c3').nextDay?.day_type).toBe('rest');
    expect(computeNextCycleCursor(sevenWithRest, 'c4').nextDay?.name).toBe('Upper');
  });

  it('resolves exact current block and never skips when days pass', () => {
    const days = makeDays([
      { id: 'd1', name: 'Push' },
      { id: 'd2', name: 'Pull' },
      { id: 'd3', name: 'Legs' },
    ]);
    const tpl = makeTemplate({ cycle_cursor_day_id: 'd2', cycle_position: 1, updated_at: '2025-01-01T00:00:00.000Z' });
    const state = resolveCycleState(tpl, days);
    expect(state.currentDay?.name).toBe('Pull');
    expect(state.nextDayAfterCurrent?.name).toBe('Legs');
    expect(state.completedBlocksLabel).toBe('Block 2 of 3');
  });
});
