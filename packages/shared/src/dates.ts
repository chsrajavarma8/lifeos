/**
 * The single date library for LIFEOS is Luxon. All date handling goes through here.
 *
 * Rules:
 * - Instants (timestamps) are stored in UTC.
 * - Daily records store the user's *local* calendar date as an ISO string 'YYYY-MM-DD',
 *   computed in the user's time zone at the moment of logging. An entry at 23:50 in
 *   Asia/Kolkata therefore lands on that local day, not on the UTC day.
 */
import { DateTime } from 'luxon';

export { DateTime };

export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

/** ISO local date, e.g. '2027-01-01'. */
export type LocalDate = string;

const LOCAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidTimeZone(zone: string): boolean {
  return DateTime.now().setZone(zone).isValid;
}

export function isLocalDate(value: string): boolean {
  return LOCAL_DATE_RE.test(value) && DateTime.fromISO(value).isValid;
}

/** The local calendar date of an instant in a time zone. */
export function localDateOf(instant: Date | string | number, zone: string): LocalDate {
  const dt =
    instant instanceof Date
      ? DateTime.fromJSDate(instant)
      : typeof instant === 'number'
        ? DateTime.fromMillis(instant)
        : DateTime.fromISO(instant);
  return dt.setZone(zone).toISODate() as LocalDate;
}

/** Today's local date in a time zone. `now` is injectable for tests. */
export function todayLocal(zone: string, now: Date = new Date()): LocalDate {
  return localDateOf(now, zone);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return DateTime.fromISO(date).plus({ days }).toISODate() as LocalDate;
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  return Math.round(DateTime.fromISO(b).diff(DateTime.fromISO(a), 'days').days);
}

/** 1 = Monday ... 7 = Sunday (ISO weekday). */
export function isoWeekday(date: LocalDate): number {
  return DateTime.fromISO(date).weekday;
}

/** Inclusive list of local dates from start to end. */
export function dateRange(start: LocalDate, end: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  let cur = start;
  while (cur <= end) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/** Combine a local date and 'HH:mm' wall-clock time in a zone into a UTC Date. */
export function zonedDateTime(date: LocalDate, time: string, zone: string): Date {
  const dt = DateTime.fromISO(`${date}T${time}`, { zone });
  if (!dt.isValid) throw new Error(`Invalid date/time: ${date} ${time} ${zone}`);
  return dt.toJSDate();
}

/** Start of a local day in a zone, as a UTC Date. */
export function startOfLocalDay(date: LocalDate, zone: string): Date {
  return DateTime.fromISO(date, { zone }).startOf('day').toJSDate();
}

/** Convert a LocalDate to a JS Date at UTC midnight, the form Prisma uses for @db.Date. */
export function localDateToDbDate(date: LocalDate): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Convert a Prisma @db.Date value (UTC midnight) back to a LocalDate. */
export function dbDateToLocalDate(date: Date): LocalDate {
  return date.toISOString().slice(0, 10);
}

/**
 * Minutes between a bedtime and a wake time given as 'HH:mm', crossing midnight when
 * the wake time is not after the bedtime. 23:30 -> 07:00 = 450 minutes.
 */
export function durationAcrossMidnight(bedtime: string, wake: string): number {
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) {
      throw new Error(`Invalid time: ${t}`);
    }
    return h * 60 + m;
  };
  const b = toMin(bedtime);
  const w = toMin(wake);
  return w > b ? w - b : 24 * 60 - b + w;
}

/** Time-of-day greeting bucket in the user's zone. */
export function greetingPart(zone: string, now: Date = new Date()): 'morning' | 'afternoon' | 'evening' | 'night' {
  const hour = DateTime.fromJSDate(now).setZone(zone).hour;
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}
