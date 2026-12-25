import { DateTime } from 'luxon';
import type { LocalDate } from '../dates';

export function daysInYear(year: number): number {
  return DateTime.local(year).daysInYear;
}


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
