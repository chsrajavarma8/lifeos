import { Router } from 'express';
import { DateTime } from 'luxon';
import { missedActionSchema, taskCreateSchema, taskUpdateSchema, localDateToDbDate, dbDateToLocalDate, addDays, hhmmToMin, type LocalDate } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { crudRouter, pick } from '../lib/crud';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { badRequest, conflict, notFound } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { toJson } from '../lib/serialize';
import { assertNoOverlap, freeTimeOn, instantAt } from '../services/planner';

const toDb = (v: string) => localDateToDbDate(v);

export function tasksRouter() {
  const r = Router();

  /** Tasks whose day has passed without completion (or today's past blocks not done). */
  r.get('/missed', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const rows = await prisma.task.findMany({
      where: { userId: ctx.userId, status: { in: ['NOT_STARTED', 'IN_PROGRESS'] }, date: { lt: localDateToDbDate(ctx.today), gte: localDateToDbDate(addDays(ctx.today, -14)) } },
      orderBy: { date: 'desc' },
    });
    res.json(toJson(rows));
  }));

  /** Choices for a missed task: a shorter version today, specific free slots, postpone, or drop. */
  r.get('/:id/missed-options', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const task = await prisma.task.findFirst({ where: { id: String(req.params.id), userId: ctx.userId } });
    if (!task) throw notFound('Task');
    const minutes = task.estimateMin ?? 30;
    const nowMin = Math.ceil(DateTime.now().setZone(ctx.timeZone).diff(DateTime.now().setZone(ctx.timeZone).startOf('day'), 'minutes').minutes / 15) * 15;
    const slots: Array<{ date: LocalDate; startTime: string; endTime: string }> = [];
    for (const date of [ctx.today, addDays(ctx.today, 1), addDays(ctx.today, 2)]) {
      const free = await freeTimeOn(ctx.userId, ctx.timeZone, date, minutes + 20);
      for (const s of free.slots) {
        const start = Math.max(s.start + 10, date === ctx.today ? nowMin : 0);
        if (s.end - 10 - start < minutes) continue;
        const hh = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        slots.push({ date, startTime: hh(start), endTime: hh(start + minutes) });
        if (slots.length >= 3) break;
      }
      if (slots.length >= 3) break;
    }
    res.json({ task: toJson(task), shorterMinutes: Math.max(10, Math.round(minutes / 2 / 5) * 5), slots });
  }));

  r.post('/:id/missed', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const task = await prisma.task.findFirst({ where: { id: String(req.params.id), userId: ctx.userId } });
    if (!task) throw notFound('Task');
    const a = parse(missedActionSchema, req.body);
    const oldDate = task.date;
    if (a.action === 'drop') {
      await prisma.task.delete({ where: { id: task.id } });
      return res.json({ ok: true, action: 'drop' });
    }
    if (a.action === 'postpone') {
      if (a.date <= ctx.today && oldDate && dbDateToLocalDate(oldDate) >= a.date) throw badRequest('Choose a later date');
      const t = await prisma.task.update({ where: { id: task.id }, data: { date: toDb(a.date), postponedFrom: oldDate, status: 'NOT_STARTED' } });
      return res.json({ ok: true, action: 'postpone', task: toJson(t) });
    }
    let date: LocalDate;
    let start: number;
    let minutes = task.estimateMin ?? 30;
    if (a.action === 'shorter') {
      minutes = a.minutes;
      date = ctx.today;
      const free = await freeTimeOn(ctx.userId, ctx.timeZone, date, minutes + 20);
      const nowMin = DateTime.now().setZone(ctx.timeZone).diff(DateTime.now().setZone(ctx.timeZone).startOf('day'), 'minutes').minutes;
      const slot = free.slots.find((s) => s.end - 10 - Math.max(s.start + 10, nowMin) >= minutes);
      if (!slot) throw conflict('There is no free slot left today for a shorter version. Try postponing instead.');
      start = Math.ceil(Math.max(slot.start + 10, nowMin) / 5) * 5;
    } else {
      date = a.date;
      start = hhmmToMin(a.startTime);
    }
    const startAt = instantAt(date, start, ctx.timeZone);
    const endAt = instantAt(date, start + minutes, ctx.timeZone);
    await assertNoOverlap(ctx.userId, startAt, endAt);
    const [t] = await prisma.$transaction([
      prisma.task.update({ where: { id: task.id }, data: { date: toDb(date), estimateMin: minutes, postponedFrom: oldDate && dbDateToLocalDate(oldDate) !== date ? oldDate : task.postponedFrom, status: 'NOT_STARTED' } }),
      prisma.planBlock.create({ data: { userId: ctx.userId, active: true, date: toDb(date), startAt, endAt, kind: 'TASK', title: a.action === 'shorter' ? `${task.title} (short version)` : task.title, taskId: task.id } }),
    ]);
    res.json({ ok: true, action: a.action, task: toJson(t) });
  }));

  r.use(crudRouter({
    model: 'task',
    create: taskCreateSchema,
    update: taskUpdateSchema,
    owned: { goalId: 'goal' },
    rangeField: 'date',
    orderBy: [{ topRank: { sort: 'asc', nulls: 'last' } }, { priority: 'asc' }, { createdAt: 'asc' }],
    listWhere: (q) => (q.status ? { status: q.status } : q.undated === 'true' ? { date: null } : {}),
    toData: async (input, ctx, mode) => {
      const data = pick(input, { date: toDb, dueAt: (v: string) => new Date(v) });
      if (input.status === 'COMPLETED') data.completedAt = new Date();
      else if (input.status) data.completedAt = null;
      if (input.topRank && (input.date || mode === 'create')) {
        // Keep at most three top priorities per day: the slot is taken over.
        const day = input.date ?? ctx.today;
        await prisma.task.updateMany({ where: { userId: ctx.userId, date: toDb(day), topRank: input.topRank }, data: { topRank: null } });
        if (!input.date) data.date = toDb(day);
      }
      return data;
    },
  }));
  return r;
}
