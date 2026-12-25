import { Router } from 'express';
import { z } from 'zod';
import {
  addDays, dateRange, dbDateToLocalDate, habitCompletion, habitCreateSchema, habitLogSchema, habitStreaks, habitUpdateSchema,
  isPausedOn, isScheduledOn, isoWeekday, localDateSchema, localDateToDbDate, weekdayPattern, type HabitScheduleInput,
} from '@lifeos/shared';
import type { Habit, HabitLog, HabitPause } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { crudRouter, pick } from '../lib/crud';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { badRequest, notFound } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { toJson } from '../lib/serialize';

const dbd = (d: string) => localDateToDbDate(d);
const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function scheduleOf(h: Habit & { pauses: HabitPause[] }): HabitScheduleInput {
  return {
    daysOfWeek: h.daysOfWeek,
    startDate: dbDateToLocalDate(h.startDate),
    pauses: h.pauses.map((p) => ({ start: dbDateToLocalDate(p.startDate), end: p.endDate ? dbDateToLocalDate(p.endDate) : null })),
  };
}

/** Everything the Habits page and dashboard need, computed from logs. */
export function habitReport(h: Habit & { pauses: HabitPause[]; logs: HabitLog[] }, from: string, to: string, today: string) {
  const sched = scheduleOf(h);
  const done = h.logs.filter((l) => l.completed).map((l) => dbDateToLocalDate(l.date));
  const streak = habitStreaks(sched, done, today);
  const completion = habitCompletion(sched, done, from, to > today ? today : to);
  const doneSet = new Set(done);
  const days = dateRange(from, to).map((d) => ({
    date: d,
    scheduled: isScheduledOn(d, sched),
    paused: isPausedOn(d, sched.pauses),
    completed: doneSet.has(d),
    future: d > today,
  }));
  // Missed-day pattern over the last 8 weeks, past days only.
  const patternFrom = addDays(today, -56);
  const pattern = weekdayPattern(
    dateRange(patternFrom < sched.startDate ? sched.startDate : patternFrom, addDays(today, -1)).map((d) => ({
      weekday: isoWeekday(d), scheduled: isScheduledOn(d, sched) && !isPausedOn(d, sched.pauses), completed: doneSet.has(d),
    })),
  );
  const weakest = pattern.filter((p) => p.percent !== null && p.scheduled >= 3).sort((a, b) => a.percent! - b.percent!)[0];
  const strongest = pattern.filter((p) => p.percent !== null && p.scheduled >= 3).sort((a, b) => b.percent! - a.percent!)[0];
  const insight = weakest && strongest && weakest.percent! < strongest.percent! - 20
    ? `${WD[weakest.weekday - 1]}s are the hardest for this habit (${Math.round(weakest.percent!)}% done). A smaller version on ${WD[weakest.weekday - 1]}s might help.`
    : null;
  return {
    ...toJson({ ...h, logs: undefined }) as object,
    pausedNow: h.paused,
    current: streak.current,
    longest: streak.longest,
    completion,
    days,
    pattern,
    insight,
    scheduledToday: isScheduledOn(today, sched) && !isPausedOn(today, sched.pauses) && !h.paused,
    doneToday: doneSet.has(today),
  };
}

export function habitsRouter() {
  const r = Router();

  r.get('/report', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const q = parse(z.object({ from: localDateSchema.optional(), to: localDateSchema.optional() }), req.query);
    const to = q.to ?? ctx.today;
    const from = q.from ?? addDays(to, -29);
    const habits = await prisma.habit.findMany({
      where: { userId: ctx.userId, archivedAt: null },
      include: { pauses: true, logs: true },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ from, to, today: ctx.today, habits: habits.map((h) => habitReport(h, from, to, ctx.today)) });
  }));

  /** Tick or untick a day. Only scheduled, unpaused, non-future days can be logged. */
  // For counted habits (e.g. "read 20 pages"): sets today's count; done when it reaches the target.
  r.put('/:id/count', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const h = await prisma.habit.findFirst({ where: { id: String(req.params.id), userId: ctx.userId }, include: { pauses: true } });
    if (!h) throw notFound('Habit');
    const input = parse(z.object({ date: localDateSchema, count: z.number().int().min(0).max(10000) }), req.body);
    if (input.date > ctx.today) throw badRequest('Future days can’t be logged yet');
    const sched = scheduleOf(h);
    if (!isScheduledOn(input.date, sched)) throw badRequest('This habit isn’t scheduled on that day');
    if (input.count === 0) await prisma.habitLog.deleteMany({ where: { habitId: h.id, date: dbd(input.date) } });
    else {
      const data = { count: input.count, completed: input.count >= h.targetCount };
      await prisma.habitLog.upsert({ where: { habitId_date: { habitId: h.id, date: dbd(input.date) } }, update: data, create: { userId: ctx.userId, habitId: h.id, date: dbd(input.date), ...data } });
    }
    res.json({ count: input.count, target: h.targetCount, completed: input.count >= h.targetCount });
  }));

  r.put('/:id/log', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const h = await prisma.habit.findFirst({ where: { id: String(req.params.id), userId: ctx.userId }, include: { pauses: true } });
    if (!h) throw notFound('Habit');
    const input = parse(habitLogSchema, req.body);
    if (input.date > ctx.today) throw badRequest('Future days can’t be ticked yet');
    const sched = scheduleOf(h);
    if (!isScheduledOn(input.date, sched)) throw badRequest('This habit isn’t scheduled on that day');
    if (isPausedOn(input.date, sched.pauses)) throw badRequest('This habit was paused on that day');
    if (input.completed) {
      await prisma.habitLog.upsert({
        where: { habitId_date: { habitId: h.id, date: dbd(input.date) } },
        update: { completed: true, note: input.note ?? null },
        create: { userId: ctx.userId, habitId: h.id, date: dbd(input.date), completed: true, note: input.note ?? null },
      });
    } else {
      await prisma.habitLog.deleteMany({ where: { habitId: h.id, date: dbd(input.date) } });
    }
    res.json({ ok: true });
  }));

  r.post('/:id/pause', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const h = await prisma.habit.findFirst({ where: { id: String(req.params.id), userId: ctx.userId } });
    if (!h) throw notFound('Habit');
    if (h.paused) throw badRequest('Already paused');
    await prisma.$transaction([
      prisma.habitPause.create({ data: { userId: ctx.userId, habitId: h.id, startDate: dbd(ctx.today) } }),
      prisma.habit.update({ where: { id: h.id }, data: { paused: true } }),
    ]);
    res.json({ ok: true });
  }));

  r.post('/:id/resume', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const h = await prisma.habit.findFirst({ where: { id: String(req.params.id), userId: ctx.userId } });
    if (!h) throw notFound('Habit');
    const open = await prisma.habitPause.findFirst({ where: { habitId: h.id, endDate: null } });
    await prisma.$transaction([
      ...(open
        ? [open.startDate.toISOString().slice(0, 10) === ctx.today
            ? prisma.habitPause.delete({ where: { id: open.id } }) // paused and resumed the same day: no pause at all
            : prisma.habitPause.update({ where: { id: open.id }, data: { endDate: dbd(addDays(ctx.today, -1)) } })]
        : []),
      prisma.habit.update({ where: { id: h.id }, data: { paused: false } }),
    ]);
    res.json({ ok: true });
  }));

  r.use(crudRouter({
    model: 'habit', create: habitCreateSchema, update: habitUpdateSchema, owned: { goalId: 'goal' }, orderBy: { createdAt: 'asc' },
    listWhere: () => ({ archivedAt: null }),
    toData: (input, ctx, mode) => ({
      ...pick(input, { startDate: dbd }),
      ...(mode === 'create' && !input.startDate ? { startDate: dbd(ctx.today) } : {}),
      ...(mode === 'create' ? { source: 'manual' } : {}),
    }),
  }));
  return r;
}
