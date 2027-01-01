import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Moon, CalendarPlus, Dumbbell, Trash2, Sparkles, Play } from 'lucide-react';
import { Card, Badge, Button } from '../ui/primitives';
import type { WeightUnit, WorkoutDay, WorkoutSession, WorkoutTemplate } from '../../types/domain';
import { generateWorkoutCalendarIcs, toLocalDateKey, WEEKDAY_LABELS } from '../../lib/calendar-ics';
import { saveOrShareTextFile } from '../../lib/export-file';
import { cn, formatVolume } from '../../lib/utils';

interface WorkoutCalendarProps {
  sessions: WorkoutSession[];
  activeTemplate: WorkoutTemplate | null;
  templateDays: WorkoutDay[];
  defaultRestWeekdays: number[];
  unit: WeightUnit;
  onOpenSession: (sessionId: string) => void;
  onLogRestForDate: (isoDate: string) => Promise<void>;
  onDeleteRestSession: (session: WorkoutSession) => Promise<void>;
  onStartWorkoutToday?: () => void;
  onExportSuccess?: (msg: string) => void;
}

export const WorkoutCalendar: React.FC<WorkoutCalendarProps> = ({
  sessions,
  activeTemplate,
  templateDays,
  defaultRestWeekdays,
  unit,
  onOpenSession,
  onLogRestForDate,
  onDeleteRestSession,
  onStartWorkoutToday,
  onExportSuccess,
}) => {
  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedKey, setSelectedKey] = useState<string>(todayKey);

  const restSet = useMemo(() => new Set(defaultRestWeekdays), [defaultRestWeekdays]);

  // Group completed sessions by local YYYY-MM-DD
  const sessionsByDate = useMemo(() => {
    const map = new Map<string, WorkoutSession[]>();
    for (const s of sessions) {
      if (s.status !== 'completed' || !s.completed_at) continue;
      const k = toLocalDateKey(new Date(s.completed_at));
      const arr = map.get(k);
      if (arr) arr.push(s);
      else map.set(k, [s]);
    }
    return map;
  }, [sessions]);

  // Project upcoming split blocks across future non-rest weekdays (up to 60 days ahead)
  const projectedByDate = useMemo(() => {
    const map = new Map<string, WorkoutDay>();
    if (!activeTemplate || templateDays.length === 0) return map;
    const sorted = [...templateDays].sort((a, b) => a.order_index - b.order_index);
    const hasCompletedToday = (sessionsByDate.get(todayKey) ?? []).length > 0;
    let cursorIdx = Math.max(
      0,
      sorted.findIndex((d) => d.id === activeTemplate.cycle_cursor_day_id)
    );
    const startOffset = hasCompletedToday ? 1 : 0;
    for (let offset = startOffset; offset < 62; offset++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
      if (restSet.has(d.getDay())) continue;
      map.set(toLocalDateKey(d), sorted[cursorIdx % sorted.length]);
      cursorIdx += 1;
    }
    return map;
  }, [activeTemplate, templateDays, restSet, sessionsByDate, todayKey]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  // Build Monday-first calendar cells
  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const jsDay = first.getDay(); // 0=Sun..6=Sat
    const mondayOffset = jsDay === 0 ? 6 : jsDay - 1;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<{ date: Date; key: string; inMonth: boolean }> = [];

    for (let i = mondayOffset - 1; i >= 0; i--) {
      const d = new Date(viewYear, viewMonth, -i);
      list.push({ date: d, key: toLocalDateKey(d), inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewYear, viewMonth, day);
      list.push({ date: d, key: toLocalDateKey(d), inMonth: true });
    }
    while (list.length % 7 !== 0) {
      const last = list[list.length - 1].date;
      const d = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
      list.push({ date: d, key: toLocalDateKey(d), inMonth: false });
    }
    return list;
  }, [viewYear, viewMonth]);

  const selectedDate = useMemo(() => {
    const [y, m, d] = selectedKey.split('-').map(Number);
    return new Date(y, m - 1, d);
  }, [selectedKey]);

  const selectedSessions = sessionsByDate.get(selectedKey) ?? [];
  const selectedIsDefaultRest = restSet.has(selectedDate.getDay());
  const selectedProjected = projectedByDate.get(selectedKey) ?? null;
  const selectedIsFuture = selectedKey > todayKey;
  const selectedIsToday = selectedKey === todayKey;
  const hasWorkoutOnSelected = selectedSessions.some((s) => s.workout_type === 'workout');
  const loggedRestOnSelected = selectedSessions.find((s) => s.workout_type === 'rest') ?? null;

  const handleShiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const handleExportIcs = async () => {
    const ics = generateWorkoutCalendarIcs({
      sessions,
      activeTemplate,
      templateDays,
      defaultRestWeekdays,
      unit,
    });
    const filename = `smart-gym-calendar-${todayKey}.ics`;
    const result = await saveOrShareTextFile({
      filename,
      content: ics,
      mimeType: 'text/calendar;charset=utf-8',
      title: 'Export SMART GYM Calendar (.ics)',
    });
    if (result !== 'cancelled') {
      onExportSuccess?.(
        result === 'shared'
          ? 'Calendar file ready — open with Google or Apple Calendar.'
          : `${filename} downloaded for Google / Apple Calendar.`
      );
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5 space-y-4">
        {/* Calendar Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleShiftMonth(-1)}
              aria-label="Previous month"
              className="h-9 w-9 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-lg font-bold text-[var(--text)] min-w-[155px] text-center">
              {monthLabel}
            </h2>
            <button
              type="button"
              onClick={() => handleShiftMonth(1)}
              aria-label="Next month"
              className="h-9 w-9 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setViewYear(today.getFullYear());
                setViewMonth(today.getMonth());
                setSelectedKey(todayKey);
              }}
            >
              Today
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExportIcs}>
              <CalendarPlus className="h-4 w-4" /> Sync / Export .ics
            </Button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAY_LABELS.map((w) => (
            <div
              key={w.idx}
              className={cn(
                'text-[10px] font-bold uppercase tracking-wider py-1',
                restSet.has(w.idx) ? 'text-[#38bdf8]' : 'text-[var(--text-dim)]'
              )}
            >
              {w.short}
            </div>
          ))}
        </div>

        {/* Month Grid */}
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const list = sessionsByDate.get(cell.key) ?? [];
            const hasWorkout = list.some((s) => s.workout_type === 'workout');
            const hasRest = list.some((s) => s.workout_type === 'rest');
            const isDefaultRest = restSet.has(cell.date.getDay());
            const isBonusWorkout = hasWorkout && isDefaultRest;
            const projected = projectedByDate.get(cell.key);
            const isToday = cell.key === todayKey;
            const isSelected = cell.key === selectedKey;

            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => setSelectedKey(cell.key)}
                className={cn(
                  'min-h-[54px] sm:min-h-[64px] rounded-xl p-1.5 border flex flex-col items-center justify-between transition-all cursor-pointer text-left',
                  !cell.inMonth && 'opacity-35',
                  isSelected
                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                    : isBonusWorkout
                    ? 'border-[#fbbf24]/60 bg-[rgba(251,191,36,0.1)]'
                    : hasWorkout
                    ? 'border-[rgba(200,241,53,0.35)] bg-[var(--accent-soft)]'
                    : hasRest
                    ? 'border-[rgba(56,189,248,0.35)] bg-[rgba(56,189,248,0.1)]'
                    : isDefaultRest
                    ? 'border-dashed border-[var(--border)] bg-[var(--surface-2)]/40'
                    : 'border-[var(--border)] bg-[var(--surface-2)]/70 hover:border-[var(--border-strong)]'
                )}
              >
                <div className="w-full flex items-center justify-between">
                  <span
                    className={cn(
                      'text-xs font-bold tabular-nums',
                      isToday ? 'text-[var(--accent)]' : 'text-[var(--text)]'
                    )}
                  >
                    {cell.date.getDate()}
                  </span>
                  {isBonusWorkout && <Sparkles className="h-3 w-3 text-[#fbbf24]" />}
                </div>

                <div className="w-full flex flex-col items-center gap-0.5">
                  {hasWorkout ? (
                    <span className={cn('text-[9px] font-bold truncate max-w-full', isBonusWorkout ? 'text-[#fbbf24]' : 'text-[var(--accent)]')}>
                      {list.filter((s) => s.workout_type === 'workout')[0].workout_day_name_snapshot}
                    </span>
                  ) : hasRest ? (
                    <Moon className="h-3 w-3 text-[#38bdf8]" />
                  ) : isDefaultRest ? (
                    <span className="text-[9px] text-[var(--text-dim)]">Rest</span>
                  ) : projected && cell.key >= todayKey ? (
                    <span className="text-[9px] text-[var(--text-muted)] truncate max-w-full">
                      {projected.name}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 text-[11px] text-[var(--text-dim)] pt-1 border-t border-[var(--border)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" /> Workout
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#fbbf24]" /> Counted on Rest Day
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#38bdf8]" /> Logged Rest
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-[var(--text-dim)]" /> Default Rest
          </span>
        </div>
      </Card>

      {/* Selected Day Inspector */}
      <Card className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="font-display font-bold text-base text-[var(--text)]">
              {selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              {selectedIsToday && <Badge variant="accent">Today</Badge>}
              {selectedIsDefaultRest && <Badge variant="info">Default Rest Day</Badge>}
              {hasWorkoutOnSelected && selectedIsDefaultRest && (
                <Badge variant="warning">Bonus / Counted Workout</Badge>
              )}
            </div>
          </div>

          <div className="flex gap-2 flex-wrap">
            {selectedIsToday && !hasWorkoutOnSelected && onStartWorkoutToday && (
              <Button size="sm" onClick={onStartWorkoutToday}>
                <Play className="h-3.5 w-3.5 fill-current" />
                {selectedIsDefaultRest ? 'Train Anyway (Count Today)' : 'Start Workout'}
              </Button>
            )}
            {!selectedIsFuture && !hasWorkoutOnSelected && !loggedRestOnSelected && (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const noonIso = new Date(
                    selectedDate.getFullYear(),
                    selectedDate.getMonth(),
                    selectedDate.getDate(),
                    12,
                    0,
                    0
                  ).toISOString();
                  await onLogRestForDate(noonIso);
                }}
              >
                <Moon className="h-3.5 w-3.5 text-[#38bdf8]" /> Mark as Rest Day
              </Button>
            )}
            {loggedRestOnSelected && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => onDeleteRestSession(loggedRestOnSelected)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove Rest Day
              </Button>
            )}
          </div>
        </div>

        {selectedSessions.length > 0 ? (
          <div className="space-y-2">
            {selectedSessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onOpenSession(s.id)}
                className="w-full p-3 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--border)] flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {s.workout_type === 'rest' ? (
                    <Moon className="h-4 w-4 text-[#38bdf8] shrink-0" />
                  ) : (
                    <Dumbbell className="h-4 w-4 text-[var(--accent)] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[var(--text)] truncate">
                      {s.workout_day_name_snapshot}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {s.workout_type === 'rest'
                        ? s.notes || 'Rest & recovery day'
                        : `${s.total_sets_completed} sets • ${s.total_reps_completed} reps`}
                    </div>
                  </div>
                </div>
                {s.workout_type === 'workout' && (
                  <span className="text-xs font-bold text-[var(--accent)] tabular-nums shrink-0">
                    {formatVolume(s.total_volume_kg, unit)}
                  </span>
                )}
              </button>
            ))}
          </div>
        ) : selectedProjected && !selectedIsDefaultRest && selectedKey >= todayKey ? (
          <p className="text-xs text-[var(--text-muted)]">
            Scheduled split block: <strong className="text-[var(--text)]">{selectedProjected.name}</strong> ({activeTemplate?.name}).
          </p>
        ) : selectedIsDefaultRest ? (
          <p className="text-xs text-[var(--text-muted)]">
            This day is marked as a default rest day in your weekly schedule, so your streak stays intact automatically.
            {selectedIsToday && ' Tap “Train Anyway (Count Today)” if you want to make up a missed workout.'}
          </p>
        ) : (
          <p className="text-xs text-[var(--text-dim)]">
            No workout logged on this day.
            {!selectedIsFuture && ' You can mark it as a rest day to preserve your streak.'}
          </p>
        )}
      </Card>
    </div>
  );
};
