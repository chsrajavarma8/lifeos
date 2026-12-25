import { createHash } from 'node:crypto';
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { DateTime, addDays, localDateSchema, localDateToDbDate, todayLocal, type LocalDate } from '@lifeos/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { AppError, badRequest } from '../lib/errors';
import { sha256 } from '../lib/crypto';
import { logger } from '../lib/logger';

/**
 * Phone sync (iPhone Shortcuts → LIFEOS), used by the hosted API at /api/device/* and by the optional
 * laptop Wi-Fi receiver at /device/*. Each request carries a device key (Bearer). Only the key's sha256
 * is stored, so a leaked database can't be used to send data. Keys never appear in logs.
 */

// ── Numbers as Shortcuts send them: 6500, "6500", "6,500" (thousands) or "312,6" (decimal comma) ──
export function shortcutNumber(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;
  const s = v.trim().replace(/\s|\u00a0|\u202f/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, '')); // 6,500 or 12,345.6
  if (/^\d+(,\d+)?$/.test(s)) return Number(s.replace(',', '.')); // 312,6
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  return NaN;
}
const metric = (max: number, label: string) => z.unknown().transform((v, ctx) => {
  const n = shortcutNumber(v);
  if (n === undefined) return undefined;
  if (Number.isNaN(n) || n < 0 || n > max) { ctx.addIssue({ code: 'custom', message: `${label} must be a number from 0 to ${max}` }); return z.NEVER; }
  return n;
}).optional();

export const healthPayloadSchema = z.object({
  /** The day the numbers are for: "2026-12-25" or a full date-time. Default: today in your time zone. */
  date: z.string().trim().max(40).optional(),
  steps: metric(200_000, 'steps'),
  activeEnergyKcal: metric(20_000, 'activeEnergyKcal'),
  distanceKm: metric(500, 'distanceKm'),
  exerciseMin: metric(1440, 'exerciseMin'),
  flights: metric(2000, 'flights'),
}).refine((b) => [b.steps, b.activeEnergyKcal, b.distanceKm, b.exerciseMin, b.flights].some((x) => x !== undefined), {
  message: 'Send at least one of steps, activeEnergyKcal, distanceKm', path: ['steps'],
});

/** Day for a health payload, in the user's zone. Accepts a date or any ISO date-time. */
export function healthDate(raw: string | undefined, tz: string): LocalDate {
  const today = todayLocal(tz);
  if (!raw) return today;
  let d: LocalDate | null = null;
  if (localDateSchema.safeParse(raw).success) d = raw as LocalDate;
  else {
    const dt = DateTime.fromISO(raw.replace(' ', 'T'), { setZone: true });
    if (dt.isValid) d = dt.setZone(tz).toISODate() as LocalDate;
  }
  if (!d) throw badRequest('Some fields need attention', { fields: { date: 'Use a date like 2026-12-25 (or an ISO 8601 date-time)' } });
  if (d > addDays(today, 1)) throw badRequest('Some fields need attention', { fields: { date: 'That day is in the future' } });
  if (d < addDays(today, -730)) throw badRequest('Some fields need attention', { fields: { date: 'That day is more than two years ago' } });
  return d;
}

/**
 * Saves one day. Fields that were not sent keep their stored value, so a Shortcut that sends only
 * steps doesn't wipe active energy sent earlier. Re-sending the same numbers changes nothing.
 */
export async function saveHealthDay(userId: string, date: LocalDate, m: { steps?: number; activeEnergyKcal?: number; distanceKm?: number; exerciseMin?: number; flights?: number }) {
  const data: Prisma.DailyStepsUncheckedUpdateInput = {};
  if (m.steps !== undefined) data.steps = Math.round(m.steps);
  if (m.activeEnergyKcal !== undefined) data.activeEnergyKcal = Math.round(m.activeEnergyKcal * 10) / 10;
  if (m.distanceKm !== undefined) data.distanceKm = Math.round(m.distanceKm * 100) / 100;
  if (m.exerciseMin !== undefined) data.activeMinutes = Math.round(m.exerciseMin);
  if (m.flights !== undefined) data.flightsClimbed = Math.round(m.flights);
  const db = localDateToDbDate(date);
  return prisma.dailySteps.upsert({
    where: { userId_date_source: { userId, date: db, source: 'device' } },
    create: { userId, date: db, source: 'device', ...(data as object) },
    update: data,
    select: { date: true, steps: true, activeEnergyKcal: true, distanceKm: true },
  });
}

// ── Calendar ──

const bool = z.union([z.boolean(), z.string().transform((s) => /^(true|yes|1)$/i.test(s.trim())), z.number().transform((n) => n !== 0)]);
const text = (max: number) => z.string().trim().max(10_000).transform((s) => s.slice(0, max));
export const calendarEventSchema = z.object({
  /** The event's identifier, if the Shortcut can send one; otherwise a fingerprint is used. */
  id: z.union([z.string(), z.number()]).transform(String).pipe(z.string().trim().min(1).max(300)).optional(),
  title: text(200).pipe(z.string().min(1)).catch('Untitled event'),
  start: z.string().trim().min(8).max(60),
  end: z.string().trim().max(60).optional(),
  allDay: bool.optional(),
  location: text(300).optional(),
  notes: text(2000).optional(),
  calendar: text(80).optional(),
});
export const calendarPayloadSchema = z.object({
  /** Days from `from` (default today) that this send covers; device events in that window mirror the list. */
  days: z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(z.number().int().min(1).max(366)).default(30),
  from: localDateSchema.optional(),
  /** Notes are private and are dropped unless this is true. */
  includeNotes: bool.optional(),
  events: z.array(z.unknown()).max(1000, 'Send at most 1000 events at a time'),
});

/** Marks events that came from the iPhone's Calendar app (stored with source 'device'). */
export const IPHONE_CAL_MARK = 'From iPhone Calendar';

/**
 * Shortcuts can send dates in many shapes. Preferred: ISO 8601 ("2026-12-25T18:30:00+05:30").
 * Also accepted: "2026-12-25 18:30", "2026-12-25T18:30" (in your time zone) and "2026-12-25" (all day).
 * Keeps the offset the phone sent, so the event's own time zone is preserved.
 */
export function parseShortcutDate(s: string, tz: string): DateTime | null {
  const t = s.trim().replace(/\u202f/g, ' ');
  const hasOffset = /([+-]\d{2}:?\d{2}|Z)$/i.test(t);
  const iso = DateTime.fromISO(t.replace(' ', 'T'), hasOffset ? { setZone: true } : { zone: tz });
  if (iso.isValid) return iso;
  for (const f of ['yyyy-MM-dd HH:mm:ss', 'yyyy-MM-dd HH:mm', 'd MMM yyyy, HH:mm', 'd MMM yyyy at HH:mm', "MMM d, yyyy 'at' h:mm a", 'MMM d, yyyy, h:mm a', "d MMM yyyy 'at' h:mm a"]) {
    const d = DateTime.fromFormat(t, f, { zone: tz, locale: 'en' });
    if (d.isValid) return d;
  }
  return null;
}

type EventRow = {
  externalKey: string; title: string; location: string | null; description: string; allDay: boolean; timeZone: string;
  startAt: Date; endAt: Date; startDate: Date | null; endDate: Date | null; isBusy: boolean;
};

export interface CalendarSyncResult { saved: number; created: number; updated: number; deleted: number; unchanged: number; skipped: number; from: LocalDate; to: LocalDate }

/**
 * Mirrors the phone's calendar for [from, from + days): new events are added, changed ones updated in
 * place (same LIFEOS id, so reminders don't fire twice), and device events no longer on the phone are
 * removed. Events you created in LIFEOS, and Google events, are never touched. Sending the same list
 * twice changes nothing. Titles and notes are stored as data only. Each event records the device that sent
 * it, and a device's send only removes its own events (or ones whose device was revoked), so two phones
 * don't erase each other's calendars.
 */
export async function syncDeviceCalendar(userId: string, deviceId: string | null, tz: string, body: unknown): Promise<CalendarSyncResult> {
  const b = parse(calendarPayloadSchema, body);
  const from: LocalDate = b.from ?? todayLocal(tz);
  const to: LocalDate = addDays(from, b.days - 1);
  const winStart = DateTime.fromISO(from, { zone: tz });
  const winEnd = DateTime.fromISO(to, { zone: tz }).plus({ days: 1 });
  let skipped = 0;
  const rows = new Map<string, EventRow>();
  for (const raw of b.events) {
    const ev = calendarEventSchema.safeParse(raw);
    if (!ev.success) { skipped++; continue; }
    const e = ev.data;
    const start = parseShortcutDate(e.start, tz);
    if (!start) { skipped++; continue; }
    const allDay = e.allDay ?? /^\d{4}-\d{2}-\d{2}$/.test(e.start.trim());
    let end = e.end ? parseShortcutDate(e.end, tz) : null;
    if (!end || end <= start) end = allDay ? start.startOf('day').plus({ days: 1 }) : start.plus({ hours: 1 });
    if (end <= winStart || start >= winEnd) { skipped++; continue; }
    const description = [IPHONE_CAL_MARK + (e.calendar ? ` · ${e.calendar}` : ''), b.includeNotes ? e.notes : undefined].filter(Boolean).join('\n');
    const zone = start.zoneName ?? tz;
    let row: EventRow;
    if (allDay) {
      const sd = start.toISODate()!;
      const ed = end.startOf('day') > start.startOf('day') ? end.startOf('day').toISODate()! : addDays(sd, 1);
      row = { externalKey: '', title: e.title, location: e.location || null, description, allDay: true, timeZone: zone,
        startAt: new Date(`${sd}T00:00:00Z`), endAt: new Date(`${ed}T00:00:00Z`), startDate: new Date(`${sd}T00:00:00Z`), endDate: new Date(`${ed}T00:00:00Z`), isBusy: false };
    } else {
      row = { externalKey: '', title: e.title, location: e.location || null, description, allDay: false, timeZone: zone,
        startAt: start.toJSDate(), endAt: end.toJSDate(), startDate: null, endDate: null, isBusy: true };
    }
    // Identifier from the phone if given; else a fingerprint of what identifies the event.
    row.externalKey = `device:${e.id ? `id:${e.id}` : `fp:${createHash('sha256').update([e.title, row.startAt.toISOString(), row.endAt.toISOString(), row.allDay].join('|')).digest('hex').slice(0, 32)}`}`;
    if (!rows.has(row.externalKey)) rows.set(row.externalKey, row); // the same event twice in one send counts once
  }
  if (b.events.length > 0 && rows.size === 0 && skipped > 0) {
    throw badRequest(`None of the ${skipped} events could be read. Send start and end as ISO 8601 dates (Format Date → ISO 8601 in Shortcuts).`);
  }

  // Device events currently stored in the window (all-day ones are stored at UTC midnight).
  const lo = new Date(Math.min(winStart.toMillis(), Date.parse(`${from}T00:00:00Z`)));
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.calendarEvent.findMany({ where: { userId, source: 'device', startAt: { gte: lo, lt: winEnd.toJSDate() }, ...(deviceId ? { OR: [{ deviceId }, { deviceId: null }] } : {}) } });
    const byKey = new Map(existing.filter((e) => e.externalKey).map((e) => [e.externalKey!, e]));
    const toDelete = existing.filter((e) => !e.externalKey || !rows.has(e.externalKey)).map((e) => e.id);
    const toCreate: EventRow[] = [];
    let updated = 0, unchanged = 0;
    for (const r of rows.values()) {
      const cur = byKey.get(r.externalKey);
      if (!cur) { toCreate.push(r); continue; }
      const same = cur.deviceId === deviceId && cur.title === r.title && cur.location === r.location && (cur.description ?? '') === r.description && cur.allDay === r.allDay
        && cur.startAt.getTime() === r.startAt.getTime() && cur.endAt.getTime() === r.endAt.getTime() && cur.timeZone === r.timeZone;
      if (same) { unchanged++; continue; }
      await tx.calendarEvent.update({ where: { id: cur.id }, data: { ...r, deviceId, status: 'CONFIRMED' } });
      updated++;
    }
    if (toDelete.length) await tx.calendarEvent.deleteMany({ where: { userId, id: { in: toDelete } } });
    // skipDuplicates: a sync running at the same moment may have just added the same event.
    const created = toCreate.length
      ? (await tx.calendarEvent.createMany({ data: toCreate.map((r) => ({ ...r, userId, deviceId, category: 'PERSONAL' as const, source: 'device' as const })), skipDuplicates: true })).count
      : 0;
    return { created, updated, unchanged, deleted: toDelete.length };
  }, { timeout: 30_000, maxWait: 10_000 });
  return { saved: rows.size, skipped, from, to, ...result };
}

// ── Devices, history and the HTTP routes ──

export const deviceKeyPrefix = (token: string) => token.slice(0, 8);

async function deviceFor(req: Request) {
  const auth = req.headers.authorization ?? '';
  const token = /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '').trim() : '';
  if (!token) throw new AppError(401, 'unauthorized', 'Missing device key. Add the header Authorization: Bearer YOUR_DEVICE_KEY.');
  const row = await prisma.deviceToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { include: { profile: true } } } });
  if (!row) throw new AppError(401, 'unauthorized', 'Unknown or revoked device key. Create or regenerate one in LIFEOS → Settings → iPhone.');
  return row;
}

const MAX_LOGS = 200;
async function recordSync(device: { id: string; name: string; userId: string }, kind: 'HEALTH' | 'CALENDAR', ok: boolean, message: string, details?: Prisma.InputJsonValue) {
  const now = new Date();
  await prisma.$transaction([
    prisma.deviceSyncLog.create({ data: { userId: device.userId, deviceId: device.id, deviceName: device.name, kind, ok, message: message.slice(0, 300), details } }),
    prisma.deviceToken.update({
      where: { id: device.id },
      data: { lastUsedAt: now, lastStatus: ok ? 'ok' : 'error', lastError: ok ? null : message.slice(0, 300), ...(ok ? (kind === 'HEALTH' ? { lastHealthAt: now } : { lastCalendarAt: now }) : {}) },
    }),
  ]);
  // Keep the newest entries only.
  const old = await prisma.deviceSyncLog.findMany({ where: { userId: device.userId }, orderBy: { createdAt: 'desc' }, skip: MAX_LOGS, select: { id: true } });
  if (old.length) await prisma.deviceSyncLog.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
}

const errorText = (e: unknown) => {
  if (e instanceof AppError) {
    const fields = (e.details as { fields?: Record<string, string> } | undefined)?.fields;
    return fields ? `${e.message}: ${Object.entries(fields).map(([k, v]) => `${k} ${v}`).join('; ')}` : e.message;
  }
  return 'Something went wrong on our side.';
};

const requireJson = (req: Request, _res: Response, next: NextFunction) => {
  if (!req.is('application/json')) return next(new AppError(415, 'unsupported_media_type', 'Send JSON with the header Content-Type: application/json (in Shortcuts: Request Body → JSON).'));
  next();
};

/** Per-device limit, keyed by a hash of the key (the key itself is never kept in memory stores). */
const perDevice = (limit: number) => rateLimit({
  windowMs: 60 * 60_000, limit, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (req) => sha256(String(req.headers.authorization ?? 'none')).slice(0, 32),
  message: { error: { code: 'rate_limited', message: 'Too many syncs from this device in the last hour. Try again later.' } },
});
const perAddress = rateLimit({
  windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Too many requests. Try again in a minute.' } },
});

/**
 * POST /health and POST /calendar. Mounted at /api/device (hosted, HTTPS) and /device (laptop receiver).
 * Parses its own small JSON bodies; everything else under the mount falls through untouched.
 */
export function deviceSyncRouter() {
  const r = Router();
  r.post('/health', perAddress, requireJson, express.json({ limit: '16kb' }), perDevice(120), handler(async (req, res) => {
    const device = await deviceFor(req);
    const tz = device.user.profile?.timeZone ?? 'Asia/Kolkata';
    try {
      const b = parse(healthPayloadSchema, req.body);
      const date = healthDate(b.date, tz);
      const saved = await saveHealthDay(device.userId, date, b);
      const parts = [saved.steps !== null && `${saved.steps.toLocaleString('en-IN')} steps`, saved.activeEnergyKcal !== null && `${Math.round(saved.activeEnergyKcal)} kcal`, saved.distanceKm !== null && `${saved.distanceKm} km`].filter(Boolean);
      const message = `LIFEOS saved ${parts.join(', ')} for ${date}.`;
      await recordSync(device, 'HEALTH', true, `Saved ${date}`, { date, fields: Object.keys(b).filter((k) => k !== 'date' && (b as Record<string, unknown>)[k] !== undefined) });
      logger.info({ kind: 'health' }, 'device sync ok');
      res.json({ success: true, ok: true, date, device: device.name, saved: { steps: saved.steps, activeEnergyKcal: saved.activeEnergyKcal, distanceKm: saved.distanceKm }, message });
    } catch (e) {
      await recordSync(device, 'HEALTH', false, errorText(e)).catch(() => undefined);
      throw e;
    }
  }));

  r.post('/calendar', perAddress, requireJson, express.json({ limit: '1mb' }), perDevice(120), handler(async (req, res) => {
    const device = await deviceFor(req);
    const tz = device.user.profile?.timeZone ?? 'Asia/Kolkata';
    try {
      const out = await syncDeviceCalendar(device.userId, device.id, tz, req.body);
      const message = `LIFEOS synced ${out.saved} ${out.saved === 1 ? 'event' : 'events'} (${out.created} new, ${out.updated} changed, ${out.deleted} removed) from ${out.from} to ${out.to}.`
        + (out.skipped ? ` ${out.skipped} skipped (outside those days or unreadable).` : '');
      await recordSync(device, 'CALENDAR', true, `${out.saved} events · ${out.created} new · ${out.updated} changed · ${out.deleted} removed`, { ...out });
      logger.info({ kind: 'calendar', saved: out.saved }, 'device sync ok');
      res.json({ success: true, ok: true, message, synced: out.saved, device: device.name, ...out });
    } catch (e) {
      await recordSync(device, 'CALENDAR', false, errorText(e)).catch(() => undefined);
      throw e;
    }
  }));
  // Wrong method (e.g. a Shortcut left on GET, or the address opened in Safari): say so plainly,
  // before the private-link gate, instead of a generic "not found".
  r.all(['/health', '/calendar'], (req, res) => {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ success: false, error: { code: 'method_not_allowed', message: `Use POST for ${req.baseUrl}${req.path} (in Shortcuts: Get Contents of URL → Method → POST). This address can't be opened in a browser.` } });
  });
  // A phone (device key) asking for a path that doesn't exist, e.g. a typo: point to the right ones.
  r.use((req, res, next) => {
    if (!/^Bearer\s+lfd_/i.test(req.headers.authorization ?? '')) return next();
    res.status(404).json({ success: false, error: { code: 'not_found', message: `There is no ${req.method} ${req.baseUrl}${req.path}. Phone sync addresses: POST ${req.baseUrl}/health and POST ${req.baseUrl}/calendar.` } });
  });
  return r;
}
