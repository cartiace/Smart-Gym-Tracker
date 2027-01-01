import type { WeightUnit, WorkoutDay, WorkoutSession, WorkoutTemplate } from '../types/domain';
import { formatVolume } from './utils';

function formatIcsDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Generates an RFC 5545 .ics calendar file containing:
 * - Past completed workouts and logged rest days
 * - Projected upcoming 4 weeks of split blocks skipping configured default rest weekdays
 */
export function generateWorkoutCalendarIcs(params: {
  sessions: WorkoutSession[];
  activeTemplate: WorkoutTemplate | null;
  templateDays: WorkoutDay[];
  defaultRestWeekdays: number[];
  unit: WeightUnit;
}): string {
  const restSet = new Set(params.defaultRestWeekdays);
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SMART GYM//Workout Tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:SMART GYM Workouts',
  ];

  // 1. Completed sessions
  const completed = params.sessions.filter((s) => s.status === 'completed' && s.completed_at);
  for (const s of completed) {
    const start = new Date(s.completed_at!);
    const nextDay = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    const title =
      s.workout_type === 'rest'
        ? `Rest Day — ${s.workout_day_name_snapshot}`
        : `SMART GYM: ${s.workout_day_name_snapshot}`;
    const desc =
      s.workout_type === 'rest'
        ? s.notes || 'Recovery & rest day.'
        : [
            `Split: ${s.template_name_snapshot}`,
            `Volume: ${formatVolume(s.total_volume_kg, params.unit)}`,
            `Sets / Reps: ${s.total_sets_completed} sets, ${s.total_reps_completed} reps`,
            s.notes ? `Notes: ${s.notes}` : '',
          ]
            .filter(Boolean)
            .join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:smartgym-session-${s.id}@smartgym.local`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${formatIcsDate(start)}`,
      `DTEND;VALUE=DATE:${formatIcsDate(nextDay)}`,
      `SUMMARY:${escapeIcsText(title)}`,
      `DESCRIPTION:${escapeIcsText(desc)}`,
      'END:VEVENT'
    );
  }

  // 2. Projected next 28 days of active split blocks (skipping default rest weekdays)
  const workoutBlocks = params.templateDays
    .slice()
    .sort((a, b) => a.order_index - b.order_index);

  if (params.activeTemplate && workoutBlocks.length > 0) {
    const today = new Date();
    const todayKey = formatIcsDate(today);
    const hasCompletedToday = completed.some((s) => formatIcsDate(new Date(s.completed_at!)) === todayKey);

    let cursorIdx = Math.max(
      0,
      workoutBlocks.findIndex((d) => d.id === params.activeTemplate!.cycle_cursor_day_id)
    );

    const startOffset = hasCompletedToday ? 1 : 0;
    for (let offset = startOffset; offset < 28; offset++) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
      const nextDate = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
      const isDefaultRest = restSet.has(date.getDay());

      if (isDefaultRest) {
        lines.push(
          'BEGIN:VEVENT',
          `UID:smartgym-rest-${formatIcsDate(date)}@smartgym.local`,
          `DTSTAMP:${nowStamp}`,
          `DTSTART;VALUE=DATE:${formatIcsDate(date)}`,
          `DTEND;VALUE=DATE:${formatIcsDate(nextDate)}`,
          'SUMMARY:SMART GYM: Default Rest Day',
          'DESCRIPTION:Scheduled rest day. Train anyway inside SMART GYM if making up a missed session.',
          'END:VEVENT'
        );
        continue;
      }

      const block = workoutBlocks[cursorIdx % workoutBlocks.length];
      cursorIdx += 1;
      const summary =
        block.day_type === 'rest'
          ? `SMART GYM: ${block.name} (Cycle Rest)`
          : `SMART GYM (Planned): ${block.name}`;
      lines.push(
        'BEGIN:VEVENT',
        `UID:smartgym-plan-${formatIcsDate(date)}-${block.id}@smartgym.local`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${formatIcsDate(date)}`,
        `DTEND;VALUE=DATE:${formatIcsDate(nextDate)}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        `DESCRIPTION:${escapeIcsText(`Split: ${params.activeTemplate.name}. Cycle advances on completed sessions.`)}`,
        'END:VEVENT'
      );
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export const WEEKDAY_LABELS = [
  { idx: 1, short: 'Mon', long: 'Monday' },
  { idx: 2, short: 'Tue', long: 'Tuesday' },
  { idx: 3, short: 'Wed', long: 'Wednesday' },
  { idx: 4, short: 'Thu', long: 'Thursday' },
  { idx: 5, short: 'Fri', long: 'Friday' },
  { idx: 6, short: 'Sat', long: 'Saturday' },
  { idx: 0, short: 'Sun', long: 'Sunday' },
] as const;

export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}
