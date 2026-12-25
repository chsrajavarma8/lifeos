import { addDays, isoWeekday, type LocalDate } from '../dates';

export interface HabitScheduleInput {
  /** ISO weekdays (1 = Monday ... 7 = Sunday) on which the habit is scheduled. */
  daysOfWeek: number[];
  /** First local date the habit exists. */
  startDate: LocalDate;
  /** Paused periods; `end` is inclusive, null means still paused. */
  pauses: Array<{ start: LocalDate; end: LocalDate | null }>;
}

export function isPausedOn(date: LocalDate, pauses: HabitScheduleInput['pauses']): boolean {
  return pauses.some((p) => date >= p.start && (p.end === null || date <= p.end));
}

export function isScheduledOn(date: LocalDate, h: HabitScheduleInput): boolean {
  return date >= h.startDate && h.daysOfWeek.includes(isoWeekday(date));
}

export interface StreakResult {
  current: number;
  longest: number;
}

/**
 * Streaks count scheduled days only. Paused days neither break nor extend a streak.
 * Today counts if already completed; if not yet completed, today does not break the streak.
 */
export function habitStreaks(
  h: HabitScheduleInput,
  completedDates: Iterable<LocalDate>,
  today: LocalDate,
): StreakResult {
  const done = new Set(completedDates);
  let longest = 0;
  let run = 0;
  for (let d = h.startDate; d <= today; d = addDays(d, 1)) {
    if (!isScheduledOn(d, h) || isPausedOn(d, h.pauses)) continue;
    if (done.has(d)) {
      run += 1;
      longest = Math.max(longest, run);
    } else if (d !== today) {
      run = 0;
    }
  }
  return { current: run, longest };
}

/** Completion % over scheduled, unpaused days in [from, to]; null if no such days. */
export function habitCompletion(
  h: HabitScheduleInput,
  completedDates: Iterable<LocalDate>,
  from: LocalDate,
  to: LocalDate,
): { percent: number | null; scheduled: number; completed: number } {
  const done = new Set(completedDates);
  let scheduled = 0;
  let completed = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!isScheduledOn(d, h) || isPausedOn(d, h.pauses)) continue;
    scheduled += 1;
    if (done.has(d)) completed += 1;
  }
  return { percent: scheduled === 0 ? null : (completed / scheduled) * 100, scheduled, completed };
}

export const STREAK_FORMULA =
  'Consecutive scheduled days completed. Unscheduled and paused days are skipped: they neither break nor extend a streak. Today only counts once done.';
