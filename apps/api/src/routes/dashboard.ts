import { Router } from 'express';
import { z } from 'zod';
import { DateTime } from 'luxon';
import {
  DAILY_PROGRESS_FORMULA, FITNESS_FORMULA, HABITS_FORMULA, HEALTH_FORMULA, PRODUCTIVITY_FORMULA, addDays, dailyProgress, fitnessScore,
  dbDateToLocalDate, habitsScore, healthScore, isoWeekday, localDateSchema, localDateToDbDate, productivityScore, startOfWeek, sumNutrients, waterSummary,
  type TaskState,
} from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { toJson } from '../lib/serialize';
import { healthSeries } from '../services/daily';
import { classesInRange, eventsInRange, importantDatesInRange } from '../services/calendar';
import { habitReport } from './habits';
import { WeatherError, weatherFor } from '../services/weather';
import { AppError } from '../lib/errors';

/**
 * Everything the dashboard shows for one day, from real records only. Every value is null when there is
 * no data, so the UI shows "No data yet" instead of 0. Demo rows are included and flagged, never hidden.
 */
export function dashboardRouter() {
  const r = Router();
  r.get('/', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { date } = parse(z.object({ date: localDateSchema.optional() }), req.query);
    const day = date ?? ctx.today;
    const dbd = localDateToDbDate(day);
    const prefs = await prisma.preferences.findUnique({ where: { userId: ctx.userId } });
    const ws = prefs?.weekStart === 1 ? 1 : 7;
    const weekFrom = startOfWeek(day, ws);
    const weekTo = addDays(weekFrom, 6);

    const [series, week, tasks, blocks, events, classes, dates, habits, workouts, meals, upcoming, pending] = await Promise.all([
      healthSeries(ctx.userId, addDays(day, -6), day),
      healthSeries(ctx.userId, weekFrom, weekTo),
      prisma.task.findMany({ where: { userId: ctx.userId, date: dbd }, orderBy: [{ topRank: 'asc' }, { priority: 'desc' }, { createdAt: 'asc' }] }),
      prisma.planBlock.findMany({ where: { userId: ctx.userId, date: dbd, active: true }, orderBy: { startAt: 'asc' } }),
      eventsInRange(ctx.userId, ctx.timeZone, day, day),
      classesInRange(ctx.userId, ctx.timeZone, day, day),
      importantDatesInRange(ctx.userId, ctx.timeZone, day, addDays(day, 30)),
      prisma.habit.findMany({ where: { userId: ctx.userId, archivedAt: null }, include: { pauses: true, logs: true }, orderBy: { createdAt: 'asc' } }),
      prisma.workout.findMany({ where: { userId: ctx.userId, date: { gte: localDateToDbDate(weekFrom), lte: localDateToDbDate(weekTo) } } }),
      prisma.mealItem.findMany({ where: { userId: ctx.userId, meal: { date: dbd } } }),
      prisma.task.findMany({ where: { userId: ctx.userId, status: { notIn: ['COMPLETED'] }, date: { gt: dbd, lte: localDateToDbDate(addDays(day, 7)) } }, orderBy: { date: 'asc' }, take: 5 }),
      prisma.planProposal.count({ where: { userId: ctx.userId, status: 'PENDING' } }),
    ]);

    const today = series.at(-1)!;
    const water = waterSummary(today.waterMl ?? 0, prefs?.waterTargetMl ?? null, prefs?.glassSizeMl ?? 250);
    const habitRows = habits.map((h) => ({ id: h.id, name: h.name, ...habitReport(h, day, day, day) }));
    // The reading habit (e.g. "Read 20 pages"): the first active habit whose name starts with "Read" and counts pages.
    const rh = habits.find((h) => /^read/i.test(h.name) && h.targetCount > 1);
    const readingHabit = rh ? { id: rh.id, name: rh.name, target: rh.targetCount, today: rh.logs.find((l) => l.date.getTime() === dbd.getTime())?.count ?? 0 } : null;
    const todaysWorkouts = workouts.filter((w) => localDateToDbDate(day).getTime() === w.date.getTime());
    const routineToday = await prisma.routine.count({ where: { userId: ctx.userId, daysOfWeek: { has: isoWeekday(day) } } });
    const workoutState = todaysWorkouts.some((w) => w.isRestDay) ? 'rest'
      : todaysWorkouts.some((w) => w.status === 'COMPLETED') ? 'planned-done'
      : routineToday > 0 || todaysWorkouts.length > 0 ? 'planned-not-done' : 'none';
    const nutrition = meals.length ? sumNutrients(meals) : null;

    const scores = {
      health: healthScore({ waterMl: today.waterMl, waterTargetMl: prefs?.waterTargetMl ?? null, sleepMin: null, sleepTargetMin: null }), // sleep tracking is turned off
      productivity: productivityScore(tasks.map((t) => ({ status: t.status as TaskState }))),
      habits: habitsScore(habitRows.map((h) => ({ scheduledToday: h.scheduledToday, paused: h.pausedNow, completed: h.doneToday }))),
      fitness: fitnessScore({ steps: today.steps, stepsTarget: prefs?.stepsTarget ?? null, workout: workoutState }),
    };

    const agenda = [
      ...events.map((e) => ({ key: e.key, kind: 'event' as const, title: e.title, start: e.start, end: e.end, allDay: e.allDay, category: e.category, source: e.source, location: e.location })),
      ...classes.map((e) => ({ key: e.key, kind: 'class' as const, title: e.title, start: e.start, end: e.end, allDay: false, category: 'COLLEGE', source: e.source, location: e.location })),
      ...blocks.map((b) => ({ key: `block:${b.id}`, kind: 'block' as const, title: b.title, start: b.startAt.toISOString(), end: b.endAt.toISOString(), allDay: false, category: b.kind, source: b.source, location: null })),
    ].sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));

    res.json({
      date: day,
      timeZone: ctx.timeZone,
      scores: { ...scores, daily: dailyProgress(scores) },
      formulas: { daily: DAILY_PROGRESS_FORMULA, health: HEALTH_FORMULA, productivity: PRODUCTIVITY_FORMULA, habits: HABITS_FORMULA, fitness: FITNESS_FORMULA },
      agenda,
      tasks: {
        list: toJson(tasks),
        total: tasks.filter((t) => t.status !== 'POSTPONED').length,
        done: tasks.filter((t) => t.status === 'COMPLETED').length,
        upcoming: toJson(upcoming),
      },
      water: { hasData: today.waterMl !== null, ...water, glassMl: prefs?.glassSizeMl ?? 250 },
      activity: { steps: today.steps, stepsTarget: prefs?.stepsTarget ?? null, activeMinutes: today.activeMinutes, walkKm: today.walkKm, activeEnergyKcal: today.activeEnergyKcal },
      mood: { mood: today.mood, energy: today.energy },
      reading: readingHabit,
      habits: habitRows.filter((h) => h.scheduledToday).map((h) => ({ id: h.id, name: h.name, doneToday: h.doneToday, current: h.current })),
      workout: {
        state: workoutState,
        doneThisWeek: workouts.filter((w) => w.status === 'COMPLETED' && !w.isRestDay).length,
        target: prefs?.weeklyWorkoutsTarget ?? null,
      },
      nutrition: { totals: nutrition, calorieTarget: prefs?.calorieTarget ?? null, proteinTargetG: prefs?.proteinTargetG ?? null },
      week: week.map((d) => ({ date: d.date, waterMl: d.waterMl, steps: d.steps, activeEnergyKcal: d.activeEnergyKcal, workouts: d.workouts })),
      importantDates: dates.slice(0, 5),
      pendingProposals: pending,
      hasDemo: series.some((d) => d.hasDemo),
    });
  }));

  r.get('/weather', handler(async (req, res) => {
    try { res.json(await weatherFor(userIdOf(req))); }
    catch (e) { if (e instanceof WeatherError) throw new AppError(503, 'weather_unavailable', e.message); throw e; }
  }));

  /** A GitHub-style year of activity: how many things you logged each day (tasks done, habits, water, steps, workouts, meals, notes). */
  r.get('/heatmap', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { year } = parse(z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() }), req.query);
    const y = year ?? Number(ctx.today.slice(0, 4));
    const from = `${y}-01-01`, to = `${y}-12-31`;
    const date = { gte: localDateToDbDate(from), lte: localDateToDbDate(to) };
    const u = ctx.userId;
    const [tasks, habitsDone, water, steps, workouts, meals, notes] = await Promise.all([
      prisma.task.groupBy({ by: ['date'], where: { userId: u, status: 'COMPLETED', date }, _count: true }),
      prisma.habitLog.groupBy({ by: ['date'], where: { userId: u, completed: true, date }, _count: true }),
      prisma.waterLog.groupBy({ by: ['date'], where: { userId: u, date }, _count: true }),
      prisma.dailySteps.groupBy({ by: ['date'], where: { userId: u, date }, _count: true }),
      prisma.workout.groupBy({ by: ['date'], where: { userId: u, status: 'COMPLETED', isRestDay: false, date }, _count: true }),
      prisma.meal.groupBy({ by: ['date'], where: { userId: u, date }, _count: true }),
      prisma.thoughtNote.findMany({ where: { userId: u, createdAt: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T23:59:59Z`) } }, select: { createdAt: true } }),
    ]);
    const counts = new Map<string, number>();
    const add = (d: string, n: number) => counts.set(d, (counts.get(d) ?? 0) + n);
    for (const g of [tasks, habitsDone, workouts]) for (const row of g) if (row.date) add(dbDateToLocalDate(row.date), row._count);
    for (const g of [water, steps, meals]) for (const row of g) add(dbDateToLocalDate(row.date), 1); // a logged day counts once
    for (const n of notes) add(DateTime.fromJSDate(n.createdAt).setZone(ctx.timeZone).toISODate()!, 1);
    const level = (n: number) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 4 ? 2 : n <= 7 ? 3 : 4);
    const days = [...counts.entries()].filter(([d]) => d >= from && d <= to).sort(([a], [b]) => a.localeCompare(b)).map(([d, n]) => ({ date: d, count: n, level: level(n) }));
    res.json({ year: y, today: ctx.today, total: days.reduce((a, d) => a + d.count, 0), activeDays: days.length, days });
  }));
  return r;
}
