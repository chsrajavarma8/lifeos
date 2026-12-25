import { Router } from 'express';
import { z } from 'zod';
import { eventCreateSchema, eventUpdateSchema, importantDateSchema, localDateSchema, localDateToDbDate, addDays, dbDateToLocalDate, DateTime } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { crudRouter, pick } from '../lib/crud';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { forbidden, notFound, badRequest } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { toJson } from '../lib/serialize';
import { classesInRange, eventTimes, eventsInRange, importantDatesInRange } from '../services/calendar';
import { freeTimeOn } from '../services/planner';

const range = z.object({ from: localDateSchema, to: localDateSchema });

export function calendarRouter() {
  const r = Router();

  r.get('/events', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const q = parse(range, req.query);
    if (q.to < q.from || DateTime.fromISO(q.to).diff(DateTime.fromISO(q.from), 'days').days > 400) throw badRequest('Choose a range of up to 400 days');
    const [events, classes, important] = await Promise.all([
      eventsInRange(ctx.userId, ctx.timeZone, q.from, q.to),
      classesInRange(ctx.userId, ctx.timeZone, q.from, q.to),
      importantDatesInRange(ctx.userId, ctx.timeZone, q.from, q.to),
    ]);
    res.json([...events, ...classes, ...important].sort((a, b) => a.start.localeCompare(b.start)));
  }));

  r.get('/free', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { date } = parse(z.object({ date: localDateSchema }), req.query);
    const f = await freeTimeOn(ctx.userId, ctx.timeZone, date);
    res.json({ date, ...f });
  }));

  /** Markers for the year planner (events, important dates, exams, deadlines, bills, goals, milestones). */
  r.get('/year', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { year } = parse(z.object({ year: z.coerce.number().int().min(2000).max(2100) }), req.query);
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    const d = (x: string) => localDateToDbDate(x);
    const [events, important, exams, assignments, bills, goals, milestones] = await Promise.all([
      eventsInRange(ctx.userId, ctx.timeZone, from, to),
      importantDatesInRange(ctx.userId, ctx.timeZone, from, to),
      prisma.exam.findMany({ where: { userId: ctx.userId, date: { gte: d(from), lte: d(to) } } }),
      prisma.assignment.findMany({ where: { userId: ctx.userId, dueAt: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T23:59:59Z`) } } }),
      prisma.recurringBill.findMany({ where: { userId: ctx.userId, active: true } }),
      prisma.goal.findMany({ where: { userId: ctx.userId, targetDate: { gte: d(from), lte: d(to) } } }),
      prisma.goalMilestone.findMany({ where: { userId: ctx.userId, dueDate: { gte: d(from), lte: d(to) } }, include: { goal: { select: { category: true } } } }),
    ]);
    const markers: Array<{ date: string; kind: string; title: string }> = [];
    for (const e of events) markers.push({ date: e.date, kind: e.category.toLowerCase(), title: e.title });
    for (const i of important) markers.push({ date: i.date, kind: (i.calendar ?? 'important').toLowerCase(), title: i.title });
    for (const x of exams) markers.push({ date: dbDateToLocalDate(x.date), kind: 'exam', title: x.title });
    for (const a of assignments) markers.push({ date: DateTime.fromJSDate(a.dueAt).setZone(ctx.timeZone).toISODate()!, kind: 'deadline', title: a.title });
    for (const b of bills) {
      // Project bill due dates through the year.
      let due = dbDateToLocalDate(b.nextDueDate);
      const step = { WEEKLY: { weeks: 1 }, MONTHLY: { months: 1 }, QUARTERLY: { months: 3 }, YEARLY: { years: 1 } }[b.frequency];
      for (let i = 0; i < 60 && due <= to; i++) {
        if (due >= from) markers.push({ date: due, kind: 'financial', title: b.name });
        due = DateTime.fromISO(due).plus(step).toISODate()!;
      }
    }
    for (const g of goals) markers.push({ date: dbDateToLocalDate(g.targetDate!), kind: g.category === 'FITNESS' ? 'fitness' : g.category === 'FINANCIAL' ? 'financial' : 'goal', title: `Goal: ${g.title}` });
    for (const m of milestones) markers.push({ date: dbDateToLocalDate(m.dueDate!), kind: m.goal.category === 'FITNESS' ? 'fitness' : 'goal', title: `Milestone: ${m.title}` });
    res.json({ year, markers: markers.sort((a, b) => a.date.localeCompare(b.date)) });
  }));

  r.get('/raw/:id', handler(async (req, res) => {
    const ev = await prisma.calendarEvent.findFirst({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!ev) throw notFound('Event');
    res.json(toJson(ev));
  }));

  r.post('/events', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(eventCreateSchema, req.body);
    const ev = await prisma.calendarEvent.create({
      data: {
        userId: ctx.userId, title: input.title, description: input.description ?? null, location: input.location ?? null,
        category: input.category, recurrence: input.recurrence, isBusy: input.isBusy, source: 'manual', ...eventTimes(input, ctx.timeZone),
      },
    });
    res.status(201).json(toJson(ev));
  }));

  r.patch('/events/:id', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const ev = await prisma.calendarEvent.findFirst({ where: { id: String(req.params.id), userId: ctx.userId } });
    if (!ev) throw notFound('Event');
    if (ev.source === 'google') throw forbidden('This event comes from Google Calendar. Edit it in Google, or approve a change from LIFEOS.');
    if (ev.source === 'device') throw forbidden('This event comes from your iPhone Calendar. Change it on your iPhone; the next Shortcut run brings the change in.');
    const input = parse(eventUpdateSchema, req.body);
    const tz = ev.timeZone ?? ctx.timeZone;
    const cur = {
      allDay: ev.allDay,
      date: ev.allDay && ev.startDate ? dbDateToLocalDate(ev.startDate) : DateTime.fromJSDate(ev.startAt).setZone(tz).toISODate()!,
      endDate: ev.allDay && ev.endDate ? addDays(dbDateToLocalDate(ev.endDate), -1) : undefined,
      startTime: DateTime.fromJSDate(ev.startAt).setZone(tz).toFormat('HH:mm'),
      endTime: DateTime.fromJSDate(ev.endAt).setZone(tz).toFormat('HH:mm'),
    };
    const merged = { ...cur, ...pick(input) } as typeof cur;
    const timesChanged = ['allDay', 'date', 'endDate', 'startTime', 'endTime'].some((k) => k in input);
    const data = { ...pick(input, {}), ...(timesChanged ? eventTimes(merged, tz) : {}) };
    for (const k of ['date', 'endDate', 'startTime', 'endTime']) delete (data as Record<string, unknown>)[k];
    const updated = await prisma.calendarEvent.update({ where: { id: ev.id }, data });
    res.json(toJson(updated));
  }));

  r.delete('/events/:id', handler(async (req, res) => {
    const ev = await prisma.calendarEvent.findFirst({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!ev) throw notFound('Event');
    if (ev.source === 'google') throw forbidden('This event comes from Google Calendar. Delete it in Google, or disconnect the calendar.');
    if (ev.source === 'device') throw forbidden('This event comes from your iPhone Calendar. Delete it on your iPhone; the next Shortcut run removes it here.');
    await prisma.calendarEvent.delete({ where: { id: ev.id } });
    res.status(204).end();
  }));

  return r;
}

export const importantDatesRouter = () =>
  crudRouter({
    model: 'importantDate',
    create: importantDateSchema,
    update: importantDateSchema.partial(),
    rangeField: 'date',
    orderBy: { date: 'asc' },
    toData: (input) => pick(input, { date: (v: string) => localDateToDbDate(v) }),
  });
