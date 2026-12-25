import { z } from 'zod';
import { DateTime, addDays, localDateSchema, todayLocal, type LocalDate } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { badRequest } from '../lib/errors';

/** Marks events that came from the iPhone's Calendar app (stored with source 'device'). */
export const IPHONE_CAL_MARK = 'From iPhone Calendar';

const bool = z.union([z.boolean(), z.string().transform((s) => /^(true|yes|1)$/i.test(s.trim())), z.number().transform((n) => n !== 0)]);
const text = (max: number) => z.string().trim().max(10_000).transform((s) => s.slice(0, max));

export const iphoneEventSchema = z.object({
  title: text(200).pipe(z.string().min(1)).catch('Untitled event'),
  start: z.string().trim().min(8).max(60),
  end: z.string().trim().max(60).optional(),
  allDay: bool.optional(),
  location: text(300).optional(),
  notes: text(2000).optional(),
  calendar: text(80).optional(),
});
export const iphoneCalendarSchema = z.object({
  /** Days from today that this send covers; iPhone events in that window are replaced by these. */
  days: z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(z.number().int().min(1).max(366)).default(30),
  from: localDateSchema.optional(),
  events: z.array(z.unknown()).max(2000),
});

/**
 * Shortcuts can send dates in many shapes. Preferred: ISO 8601 ("2026-12-25T18:30:00+05:30").
 * Also accepted: "2026-12-25 18:30", "2026-12-25T18:30" (in your time zone) and "2026-12-25" (all day).
 */
export function parseShortcutDate(s: string, tz: string): DateTime | null {
  const t = s.trim().replace(/\u202f/g, ' ');
  const iso = DateTime.fromISO(t.replace(' ', 'T'), { zone: tz, setZone: false });
  if (iso.isValid) return iso.setZone(tz);
  for (const f of ['yyyy-MM-dd HH:mm:ss', 'yyyy-MM-dd HH:mm', 'd MMM yyyy, HH:mm', 'd MMM yyyy at HH:mm', 'MMM d, yyyy \'at\' h:mm a', 'MMM d, yyyy, h:mm a', 'd MMM yyyy \'at\' h:mm a']) {
    const d = DateTime.fromFormat(t, f, { zone: tz, locale: 'en' });
    if (d.isValid) return d;
  }
  return null;
}

/** Replaces the iPhone events in [from, from + days) with the ones sent. Titles and notes are stored as data only. */
export async function saveIphoneCalendar(userId: string, tz: string, body: unknown) {
  const b = parse(iphoneCalendarSchema, body);
  const from: LocalDate = b.from ?? todayLocal(tz);
  const to: LocalDate = addDays(from, b.days - 1);
  const winStart = DateTime.fromISO(from, { zone: tz });
  const winEnd = DateTime.fromISO(to, { zone: tz }).plus({ days: 1 });
  let skipped = 0;
  const rows = [];
  const seen = new Set<string>();
  for (const raw of b.events) {
    const ev = iphoneEventSchema.safeParse(raw);
    if (!ev.success) { skipped++; continue; }
    const e = ev.data;
    const start = parseShortcutDate(e.start, tz);
    if (!start) { skipped++; continue; }
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(e.start.trim());
    const allDay = e.allDay ?? dateOnly;
    let end = e.end ? parseShortcutDate(e.end, tz) : null;
    if (!end || end <= start) end = allDay ? start.startOf('day').plus({ days: 1 }) : start.plus({ hours: 1 });
    if (end <= winStart || start >= winEnd) { skipped++; continue; }
    const key = `${e.title}|${start.toISO()}|${end.toISO()}`;
    if (seen.has(key)) continue; // the same event sent twice (e.g. in two calendars' lists)
    seen.add(key);
    const desc = [IPHONE_CAL_MARK + (e.calendar ? ` · ${e.calendar}` : ''), e.notes].filter(Boolean).join('\n');
    if (allDay) {
      const sd = start.toISODate()!;
      const ed = end.startOf('day') > start.startOf('day') ? end.startOf('day').toISODate()! : addDays(sd, 1);
      rows.push({ userId, title: e.title, location: e.location || null, description: desc, category: 'PERSONAL' as const, source: 'device' as const, allDay: true, timeZone: tz,
        startAt: new Date(`${sd}T00:00:00Z`), endAt: new Date(`${ed}T00:00:00Z`), startDate: new Date(`${sd}T00:00:00Z`), endDate: new Date(`${ed}T00:00:00Z`), isBusy: false });
    } else {
      rows.push({ userId, title: e.title, location: e.location || null, description: desc, category: 'PERSONAL' as const, source: 'device' as const, allDay: false, timeZone: tz,
        startAt: start.toJSDate(), endAt: end.toJSDate(), isBusy: true });
    }
  }
  if (b.events.length > 0 && rows.length === 0 && skipped > 0) {
    throw badRequest(`None of the ${skipped} events could be read. Send start and end as ISO 8601 dates (Format Date → ISO 8601 in Shortcuts).`);
  }
  await prisma.$transaction([
    prisma.calendarEvent.deleteMany({ where: { userId, source: 'device', startAt: { gte: new Date(Math.min(winStart.toMillis(), Date.parse(`${from}T00:00:00Z`))), lt: winEnd.toJSDate() } } }),
    prisma.calendarEvent.createMany({ data: rows }),
  ]);
  return { saved: rows.length, skipped, from, to };
}
