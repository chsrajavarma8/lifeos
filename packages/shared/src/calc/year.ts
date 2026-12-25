import { DateTime } from 'luxon';
import { daysBetween, type LocalDate } from '../dates';

export const PLAN_YEAR = 2027;

export type YearProgress =
  | { phase: 'before'; daysUntilStart: number }
  | { phase: 'during'; dayOfYear: number; daysInYear: number; daysRemaining: number; percent: number }
  | { phase: 'after' };

export function daysInYear(year: number): number {
  return DateTime.local(year).daysInYear;
}

/** Progress through a year based on the real local date. */
export function yearProgress(today: LocalDate, year: number = PLAN_YEAR): YearProgress {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  if (today < start) return { phase: 'before', daysUntilStart: daysBetween(today, start) };
  if (today > end) return { phase: 'after' };
  const total = daysInYear(year);
  const dayOfYear = daysBetween(start, today) + 1;
  return {
    phase: 'during',
    dayOfYear,
    daysInYear: total,
    daysRemaining: total - dayOfYear,
    percent: (dayOfYear / total) * 100,
  };
}

export const YEAR_PROGRESS_FORMULA =
  'Day of the year ÷ days in the year, using today’s date in your time zone.';

export interface MonthGrid {
  month: number; // 1-12
  name: string;
  /** Weeks of 7 cells (Monday first); null cells pad before/after the month. */
  weeks: Array<Array<LocalDate | null>>;
}

/** Monday-first calendar grid for one month, computed in code. */
/** ISO weekday the week starts on: 7 = Sunday, 1 = Monday. */
export type WeekStart = 1 | 7;

/** ISO weekday numbers in display order, e.g. Sunday-first → [7, 1, 2, 3, 4, 5, 6]. */
export function weekdayOrder(weekStart: WeekStart = 7): number[] {
  return weekStart === 7 ? [7, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7];
}

/** Columns a date falls into (0–6) for the given week start. */
export const weekdayColumn = (isoWeekday: number, weekStart: WeekStart = 7) => (isoWeekday - (weekStart === 7 ? 7 : 1) + 7) % 7;

/** First day of the week containing `date`. */
export function startOfWeek(date: LocalDate, weekStart: WeekStart = 7): LocalDate {
  const d = DateTime.fromISO(date);
  return d.minus({ days: weekdayColumn(d.weekday, weekStart) }).toISODate()!;
}

export function monthGrid(year: number, month: number, weekStart: WeekStart = 1): MonthGrid {
  const first = DateTime.local(year, month, 1);
  const days = first.daysInMonth ?? 31;
  const cells: Array<LocalDate | null> = [];
  for (let i = 0; i < weekdayColumn(first.weekday, weekStart); i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(first.set({ day: d }).toISODate());
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: Array<Array<LocalDate | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return { month, name: first.toFormat('LLLL'), weeks };
}

export function yearGrid(year: number, weekStart: WeekStart = 1): MonthGrid[] {
  return Array.from({ length: 12 }, (_, i) => monthGrid(year, i + 1, weekStart));
}
