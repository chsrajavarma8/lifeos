import { Router } from 'express';
import { z } from 'zod';
import { DateTime } from 'luxon';
import {
  MET, activitySchema, addDays, bmi, bodyMetricSchema, csvImportSchema, dbDateToLocalDate, durationAcrossMidnight, estimateCalories,
  isLocalDate, localDateOf, localDateSchema, localDateToDbDate, parseCsvObjects, sleepCreateSchema, sleepStats, stepsSchema, toCsv,
  waterCreateSchema, waterSummary, wellnessSchema, zonedDateTime,
} from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { crudRouter, pick } from '../lib/crud';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { badRequest } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { toJson } from '../lib/serialize';
import { healthSeries, latestWeight } from '../services/daily';

const dbd = (d: string) => localDateToDbDate(d);
const rangeQ = z.object({ from: localDateSchema, to: localDateSchema });

function checkRange(from: string, to: string, maxDays = 1100) {
  if (to < from) throw badRequest('The end date is before the start date');
  if (DateTime.fromISO(to).diff(DateTime.fromISO(from), 'days').days > maxDays) throw badRequest(`Choose a range of up to ${maxDays} days`);
}

export function healthRouter() {
  const r = Router();

  // ── Water ──
  r.get('/water/summary', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { date } = parse(z.object({ date: localDateSchema.optional() }), req.query);
    const day = date ?? ctx.today;
    const [logs, prefs] = await Promise.all([
      prisma.waterLog.findMany({ where: { userId: ctx.userId, date: dbd(day) }, orderBy: { loggedAt: 'asc' } }),
      prisma.preferences.findUnique({ where: { userId: ctx.userId } }),
    ]);
    const consumed = logs.reduce((a, b) => a + b.amountMl, 0);
    res.json({ date: day, hasData: logs.length > 0, ...waterSummary(consumed, prefs?.waterTargetMl ?? null, prefs?.glassSizeMl ?? 250), logs: toJson(logs) });
  }));
  r.use('/water', crudRouter({
    model: 'waterLog', create: waterCreateSchema, update: waterCreateSchema.partial(), rangeField: 'date', orderBy: { loggedAt: 'desc' },
    toData: (input, ctx, mode) => {
      const out: Record<string, unknown> = input.amountMl !== undefined ? { amountMl: input.amountMl } : {};
      if (mode === 'create' || input.loggedAt) {
        const at = input.loggedAt ? new Date(input.loggedAt) : new Date();
        if (at.getTime() > Date.now() + 5 * 60_000) throw badRequest('Some fields need attention', { fields: { loggedAt: 'Water can’t be logged in the future' } });
        Object.assign(out, { loggedAt: at, date: dbd(localDateOf(at, ctx.timeZone)) });
      }
      if (mode === 'create') out.source = 'manual';
      return out;
    },
  }));

  // ── Sleep ──
  r.get('/sleep/stats', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const q = parse(rangeQ, req.query);
    checkRange(q.from, q.to);
    const [logs, prefs] = await Promise.all([
      prisma.sleepLog.findMany({ where: { userId: ctx.userId, date: { gte: dbd(q.from), lte: dbd(q.to) } }, orderBy: { date: 'asc' } }),
      prisma.preferences.findUnique({ where: { userId: ctx.userId } }),
    ]);
    const entries = logs.map((l) => ({
      date: dbDateToLocalDate(l.date), durationMin: l.durationMin, quality: l.quality,
      bedtime: DateTime.fromJSDate(l.bedtimeAt).setZone(ctx.timeZone).toFormat('HH:mm'), wake: DateTime.fromJSDate(l.wakeAt).setZone(ctx.timeZone).toFormat('HH:mm'),
    }));
    res.json({ ...sleepStats(entries, prefs?.sleepTargetMin ?? null, prefs?.sleepTime ?? null), targetMin: prefs?.sleepTargetMin ?? null, preferredBedtime: prefs?.sleepTime ?? null, preferredWake: prefs?.wakeTime ?? null, entries });
  }));
  r.use('/sleep', crudRouter({
    model: 'sleepLog', create: sleepCreateSchema, update: sleepCreateSchema.partial(), rangeField: 'date', orderBy: { date: 'desc' },
    toData: async (input, ctx, mode) => {
      if (mode === 'update' && (input.bedtime || input.wakeTime || input.date) && !(input.bedtime && input.wakeTime && input.date)) {
        throw badRequest('Some fields need attention', { fields: { bedtime: 'Send date, bedtime and wake time together' } });
      }
      const out: Record<string, unknown> = pick({ quality: input.quality, notes: input.notes });
      if (input.date && input.bedtime && input.wakeTime) {
        if (input.date > addDays(ctx.today, 1)) throw badRequest('Some fields need attention', { fields: { date: 'Sleep can’t be logged for a future date' } });
        const duration = durationAcrossMidnight(input.bedtime, input.wakeTime);
        const wakeAt = zonedDateTime(input.date, input.wakeTime, ctx.timeZone);
        Object.assign(out, { date: dbd(input.date), wakeAt, bedtimeAt: new Date(wakeAt.getTime() - duration * 60000), durationMin: duration, source: 'manual' });
      }
      return out;
    },
  }));

  // ── Body metrics & wellness ──
  r.use('/body', crudRouter({
    model: 'bodyMetric', create: bodyMetricSchema, update: z.object({ notes: z.string().max(2000).nullable().optional() }), rangeField: 'date', orderBy: { measuredAt: 'desc' },
    toData: (input, ctx) => ({ ...pick(input), date: dbd(input.date ?? ctx.today), measuredAt: new Date(), source: 'manual' }),
  }));
  r.use('/wellness', crudRouter({
    model: 'wellnessLog', create: wellnessSchema, update: wellnessSchema.partial(), rangeField: 'date', orderBy: { loggedAt: 'desc' },
    toData: (input, ctx, mode) => ({ ...pick(input), ...(mode === 'create' ? { date: dbd(input.date ?? ctx.today), loggedAt: new Date(), source: 'manual' } : input.date ? { date: dbd(input.date) } : {}) }),
  }));

  // ── Steps (daily totals) ──
  r.put('/steps', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(stepsSchema, req.body);
    if (input.date > ctx.today) throw badRequest('Some fields need attention', { fields: { date: 'Steps can’t be logged for a future date' } });
    const row = await prisma.dailySteps.upsert({
      where: { userId_date_source: { userId: ctx.userId, date: dbd(input.date), source: 'manual' } },
      update: { steps: input.steps, activeMinutes: input.activeMinutes ?? null },
      create: { userId: ctx.userId, date: dbd(input.date), steps: input.steps, activeMinutes: input.activeMinutes ?? null, source: 'manual' },
    });
    res.json(toJson(row));
  }));
  r.get('/steps', handler(async (req, res) => {
    const userId = userIdOf(req);
    const q = parse(rangeQ, req.query);
    const rows = await prisma.dailySteps.findMany({ where: { userId, date: { gte: dbd(q.from), lte: dbd(q.to) } }, orderBy: { date: 'desc' } });
    res.json(toJson(rows));
  }));
  r.delete('/steps/:id', handler(async (req, res) => {
    const { count } = await prisma.dailySteps.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!count) throw badRequest('Not found');
    res.status(204).end();
  }));

  /** CSV import of daily steps: columns date, steps, optional activeMinutes. Dry run first shows a preview. */
  r.post('/steps/import', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { csv, dryRun } = parse(csvImportSchema, req.body);
    const rows = parseCsvObjects(csv);
    if (!rows.length) throw badRequest('The file has no rows. The first line must be a header: date,steps,activeMinutes');
    const valid: Array<{ date: string; steps: number; activeMinutes: number | null }> = [];
    const errors: Array<{ line: number; message: string }> = [];
    rows.forEach((row, i) => {
      const date = row.date ?? '';
      const steps = Number(row.steps);
      const active = row.activeminutes ? Number(row.activeminutes) : null;
      if (!isLocalDate(date)) errors.push({ line: i + 2, message: `“${date}” is not a date (use YYYY-MM-DD)` });
      else if (!Number.isInteger(steps) || steps < 0 || steps > 150000) errors.push({ line: i + 2, message: `“${row.steps}” is not a valid step count` });
      else if (date > ctx.today) errors.push({ line: i + 2, message: `${date} is in the future` });
      else valid.push({ date, steps, activeMinutes: active !== null && Number.isFinite(active) ? Math.round(active) : null });
    });
    if (!dryRun) {
      if (errors.length) throw badRequest('Fix the rows with errors before importing', { errors });
      await prisma.$transaction(valid.map((v) => prisma.dailySteps.upsert({
        where: { userId_date_source: { userId: ctx.userId, date: dbd(v.date), source: 'import' } },
        update: { steps: v.steps, activeMinutes: v.activeMinutes },
        create: { userId: ctx.userId, date: dbd(v.date), steps: v.steps, activeMinutes: v.activeMinutes, source: 'import' },
      })));
    }
    res.json({ dryRun, total: rows.length, valid: valid.length, errors, preview: valid.slice(0, 10) });
  }));

  // ── Activity sessions (walks etc.) ──
  r.use('/activities', crudRouter({
    model: 'activitySession', create: activitySchema, update: activitySchema.partial(), rangeField: 'date', orderBy: [{ date: 'desc' }, { startedAt: 'desc' }],
    toData: async (input, ctx) => {
      const out: Record<string, unknown> = pick({ type: input.type, durationMin: input.durationMin, distanceKm: input.distanceKm, steps: input.steps, notes: input.notes });
      if (input.date) {
        out.date = dbd(input.date);
        out.startedAt = zonedDateTime(input.date, input.startTime ?? '12:00', ctx.timeZone);
      }
      if (input.durationMin) {
        const type = input.type ?? 'WALK';
        const met = type === 'WALK' ? (input.brisk ? MET.BRISK_WALK : MET.WALK) : MET[type];
        out.caloriesEst = estimateCalories(met, await latestWeight(ctx.userId), input.durationMin);
      }
      return { ...out, source: 'manual' };
    },
  }));

  // ── Overview, BMI and export ──
  r.get('/overview', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const q = parse(rangeQ, req.query);
    checkRange(q.from, q.to);
    const [days, profile, lastWeight, lastHeight] = await Promise.all([
      healthSeries(ctx.userId, q.from, q.to),
      prisma.profile.findUnique({ where: { userId: ctx.userId } }),
      prisma.bodyMetric.findFirst({ where: { userId: ctx.userId, weightKg: { not: null } }, orderBy: { measuredAt: 'desc' } }),
      prisma.bodyMetric.findFirst({ where: { userId: ctx.userId, heightCm: { not: null } }, orderBy: { measuredAt: 'desc' } }),
    ]);
    const heightCm = profile?.heightCm ?? lastHeight?.heightCm ?? null;
    const weightKg = lastWeight?.weightKg ?? null;
    res.json({
      days,
      latest: {
        weightKg, weightDate: lastWeight ? dbDateToLocalDate(lastWeight.date) : null, heightCm, age: profile?.age ?? null,
        bmi: bmi(weightKg, heightCm, profile?.age ?? null),
        bmiHiddenReason: profile?.age == null ? 'Add your age to see BMI' : profile.age < 18 ? 'BMI is not shown under 18' : !weightKg || !heightCm ? 'Log weight and height to see BMI' : null,
      },
    });
  }));

  r.get('/export.csv', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const q = parse(rangeQ, req.query);
    checkRange(q.from, q.to, 3700);
    const days = await healthSeries(ctx.userId, q.from, q.to);
    const headers = ['date', 'waterMl', 'sleepMin', 'sleepQuality', 'steps', 'activeMinutes', 'walkKm', 'weightKg', 'restingHr', 'systolic', 'diastolic', 'energy', 'mood', 'workouts'];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lifeos-health-${q.from}-to-${q.to}.csv"`);
    res.send(toCsv(headers, days.filter((d) => headers.slice(1).some((h) => d[h as keyof typeof d] !== null && h !== 'workouts') || d.workouts) as unknown as Array<Record<string, unknown>>));
  }));

  return r;
}
