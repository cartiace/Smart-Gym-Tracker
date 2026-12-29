import { describe, it, expect } from 'vitest';
import { compareSetWithPrevious, formatSetsInline, summarizePreviousSets } from '../lib/utils';

describe('Previous performance helpers', () => {
  it('formats uniform weights with skipped and incomplete sets as dashes', () => {
    expect(
      formatSetsInline(
        [
          { weight_kg: 40, reps: 10, is_completed: true, is_skipped: false },
          { weight_kg: 40, reps: 10, is_completed: true, is_skipped: false },
          { weight_kg: 0, reps: 0, is_completed: false, is_skipped: true },
        ],
        'kg'
      )
    ).toBe('40 kg — 10 / 10 / —');

    expect(
      formatSetsInline(
        [
          { weight_kg: 40, reps: 10, is_completed: true, is_skipped: false },
          { weight_kg: 40, reps: 0, is_completed: false, is_skipped: false },
        ],
        'kg'
      )
    ).toBe('40 kg — 10 / —');
  });

  it('formats mixed weights cleanly and marks skipped/incomplete sets', () => {
    expect(
      formatSetsInline(
        [
          { weight_kg: 40, reps: 10, is_completed: true, is_skipped: false },
          { weight_kg: 35, reps: 12, is_completed: true, is_skipped: false },
          { weight_kg: 35, reps: 0, is_completed: false, is_skipped: true },
          { weight_kg: 35, reps: 0, is_completed: false, is_skipped: false },
        ],
        'kg'
      )
    ).toBe('40×10, 35×12, Skip, —');
  });

  it('summarizes completed sets, total reps, and volume accurately', () => {
    const allDone = summarizePreviousSets([
      { weight_kg: 40, reps: 10, is_completed: true, is_skipped: false },
      { weight_kg: 40, reps: 10, is_completed: true, is_skipped: false },
      { weight_kg: 40, reps: 9, is_completed: true, is_skipped: false },
    ]);
    expect(allDone).toEqual({
      totalSets: 3,
      completedSets: 3,
      totalReps: 29,
      totalVolumeKg: 1160,
      setsLabel: '3 sets',
    });

    const partial = summarizePreviousSets([
      { weight_kg: 40, reps: 10, is_completed: true, is_skipped: false },
      { weight_kg: 40, reps: 8, is_completed: true, is_skipped: false },
      { weight_kg: 40, reps: 0, is_completed: false, is_skipped: false },
    ]);
    expect(partial.setsLabel).toBe('2/3 sets');
    expect(partial.totalReps).toBe(18);
    expect(partial.totalVolumeKg).toBe(720);
  });

  it('compares logged sets against previous workout set accurately', () => {
    expect(compareSetWithPrevious({ weight_kg: 40, reps: 10 }, { weight_kg: 40, reps: 10 }, 'kg')).toEqual({
      kind: 'match',
      label: 'Matched',
    });
    expect(compareSetWithPrevious({ weight_kg: 40, reps: 11 }, { weight_kg: 40, reps: 10 }, 'kg')).toEqual({
      kind: 'up',
      label: '+1 rep',
    });
    expect(compareSetWithPrevious({ weight_kg: 40, reps: 8 }, { weight_kg: 40, reps: 10 }, 'kg')).toEqual({
      kind: 'down',
      label: '-2 reps',
    });
    expect(compareSetWithPrevious({ weight_kg: 42.5, reps: 8 }, { weight_kg: 40, reps: 12 }, 'kg')).toEqual({
      kind: 'up',
      label: '+2.5 kg (-4r)',
    });
    expect(compareSetWithPrevious({ weight_kg: 37.5, reps: 10 }, { weight_kg: 40, reps: 10 }, 'kg')).toEqual({
      kind: 'down',
      label: '-2.5 kg',
    });
  });
});
