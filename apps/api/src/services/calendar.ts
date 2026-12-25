import { DateTime } from 'luxon';
import type { CalendarEvent } from '@prisma/client';
import {
  addDays, dbDateToLocalDate, isoWeekday, localDateToDbDate, occurrenceDates, startOfLocalDay, zonedDateTime,
  type LocalDate,
} from '@lifeos/shared';
import { prisma } from '../lib/prisma';

export interface Occurrence {
  id: string;
  /** Unique per occurrence: `${eventId}:${localDate}` for recurring events. */
  key: string;
  kind: 'event' | 'class' | 'important';
  title: string;
  category: string;
  start: string;
  end: string;
  allDay: boolean;
  date: LocalDate;
  endDate?: LocalDate;
  source: string;
  recurring: boolean;
  location: string | null;
  description: string | null;
  calendar: string | null;
  isBusy: boolean;
  editable: boolean;
}

/** All event occurrences overlapping [from, to] (local dates, inclusive) in the user's zone. */
export async function eventsInRange(userId: string, tz: string, from: LocalDate, to: LocalDate): Promise<Occurrence[]> {
  const rangeStart = startOfLocalDay(from, tz);
  const rangeEnd = startOfLocalDay(addDays(to, 1), tz);
  const rows = await prisma.calendarEvent.findMany({
    where: {
      userId,
      status: { not: 'CANCELLED' },
      OR: [
        { startAt: { lt: rangeEnd }, endAt: { gt: rangeStart } },
        { recurrence: { isEmpty: false }, startAt: { lt: rangeEnd } },
      ],
      // Only events from calendars the user selected (or local events).
      AND: [{ OR: [{ syncedCalendarId: null }, { syncedCalendar: { selected: true } }] }],
    },
    include: { syncedCalendar: { select: { summary: true } } },
    orderBy: { startAt: 'asc' },
  });
  const out: Occurrence[] = [];
  for (const e of rows) out.push(...expandEvent(e, tz, from, to, e.syncedCalendar?.summary ?? null));
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

function expandEvent(e: CalendarEvent, userTz: string, from: LocalDate, to: LocalDate, calendar: string | null): Occurrence[] {
  const tz = e.timeZone ?? userTz;
  const base = {
    id: e.id, kind: 'event' as const, title: e.title, category: e.category, allDay: e.allDay, source: e.source,
    location: e.location, description: e.description, calendar, isBusy: e.isBusy, editable: e.source !== 'google' && e.source !== 'device',
  };
  if (e.recurrence.length === 0) {
    const date = e.allDay && e.startDate ? dbDateToLocalDate(e.startDate) : DateTime.fromJSDate(e.startAt).setZone(userTz).toISODate()!;
    return [{
      ...base, key: e.id, recurring: Boolean(e.recurringEventId), date,
      endDate: e.allDay && e.endDate ? addDays(dbDateToLocalDate(e.endDate), -1) : undefined,
      start: e.startAt.toISOString(), end: e.endAt.toISOString(),
    }];
  }
  const first = e.allDay && e.startDate ? dbDateToLocalDate(e.startDate) : DateTime.fromJSDate(e.startAt).setZone(tz).toISODate()!;
  const startTime = DateTime.fromJSDate(e.startAt).setZone(tz).toFormat('HH:mm');
  const durationMs = e.endAt.getTime() - e.startAt.getTime();
  // Look back a day so occurrences that start before `from` but run into it are included.
  return occurrenceDates(first, e.recurrence, addDays(from, -1), to).flatMap((d) => {
    const start = e.allDay ? startOfLocalDay(d, tz) : zonedDateTime(d, startTime, tz);
    const end = new Date(start.getTime() + durationMs);
    if (end <= startOfLocalDay(from, userTz)) return [];
    return [{ ...base, key: `${e.id}:${d}`, recurring: true, date: d, start: start.toISOString(), end: end.toISOString() }];
  });
}

/** Weekly class sessions as occurrences. */
export async function classesInRange(userId: string, tz: string, from: LocalDate, to: LocalDate): Promise<Occurrence[]> {
  const sessions = await prisma.classSession.findMany({ where: { userId }, include: { course: { select: { name: true, code: true } } } });
  const out: Occurrence[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const wd = isoWeekday(d);
    for (const s of sessions) {
      if (s.weekday !== wd) continue;
      if (s.startDate && d < dbDateToLocalDate(s.startDate)) continue;
      if (s.endDate && d > dbDateToLocalDate(s.endDate)) continue;
      const start = zonedDateTime(d, s.startTime, tz);
      let end = zonedDateTime(d, s.endTime, tz);
      if (end <= start) end = new Date(start.getTime() + 60 * 60 * 1000);
      out.push({
        id: s.id, key: `${s.id}:${d}`, kind: 'class', title: s.course.code ? `${s.course.code} · ${s.course.name}` : s.course.name,
        category: 'COLLEGE', start: start.toISOString(), end: end.toISOString(), allDay: false, date: d, source: 'manual',
        recurring: true, location: s.location, description: null, calendar: null, isBusy: true, editable: false,
      });
    }
  }
  return out;
}

/** Important dates (yearly ones repeat) as all-day occurrences. */
export async function importantDatesInRange(userId: string, tz: string, from: LocalDate, to: LocalDate): Promise<Occurrence[]> {
  const rows = await prisma.importantDate.findMany({ where: { userId } });
  const out: Occurrence[] = [];
  for (const r of rows) {
    const first = dbDateToLocalDate(r.date);
    const dates = r.recursYearly ? occurrenceDates(first, ['RRULE:FREQ=YEARLY'], from, to) : first >= from && first <= to ? [first] : [];
    for (const d of dates) {
      out.push({
        id: r.id, key: `${r.id}:${d}`, kind: 'important', title: r.title, category: 'IMPORTANT_DATES',
        start: startOfLocalDay(d, tz).toISOString(), end: startOfLocalDay(addDays(d, 1), tz).toISOString(), allDay: true, date: d,
        source: r.source, recurring: r.recursYearly, location: null, description: r.notes, calendar: r.kind, isBusy: false, editable: true,
      });
    }
  }
  return out;
}

/** Convert API input (local date + times) to stored columns. */
export function eventTimes(input: { allDay?: boolean; date: LocalDate; endDate?: LocalDate; startTime?: string; endTime?: string }, tz: string) {
  if (input.allDay) {
    const last = input.endDate && input.endDate >= input.date ? input.endDate : input.date;
    return {
      allDay: true,
      startDate: localDateToDbDate(input.date),
      endDate: localDateToDbDate(addDays(last, 1)), // exclusive, as in Google
      startAt: startOfLocalDay(input.date, tz),
      endAt: startOfLocalDay(addDays(last, 1), tz),
      timeZone: tz,
    };
  }
  const startAt = zonedDateTime(input.date, input.startTime!, tz);
  let endAt = zonedDateTime(input.date, input.endTime!, tz);
  if (endAt <= startAt) endAt = zonedDateTime(addDays(input.date, 1), input.endTime!, tz); // crosses midnight
  return { allDay: false, startDate: null, endDate: null, startAt, endAt, timeZone: tz };
}
