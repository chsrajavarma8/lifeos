import { Router } from 'express';
import { z } from 'zod';
import { MEAL_SLOTS, addDays, bmi, dbDateToLocalDate, habitStreaks, isPausedOn, isScheduledOn, localDateSchema, localDateToDbDate, sumNutrients } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { swr, userCache } from '../lib/memoryCache';
import { WeatherError, weatherFor, type Weather } from '../services/weather';
import { AppError } from '../lib/errors';
import { scheduleOf } from './habits';
import { healthSeries } from '../services/daily';
import { classesInRange, eventsInRange, importantDatesInRange } from '../services/calendar';
import { FOOD_PLAN_MARK } from './ai';

/** A habit counts as the reading goal when its name starts with "Read" and it counts pages (target > 1). */
export const isReadingHabit = (h: { name: string; targetCount: number }) => /^read/i.test(h.name) && h.targetCount > 1;

/**
 * Everything the dashboard shows, in one call: today's food, water, activities checklist, reading and the
 * weather. Cached per user (stale-while-revalidate) and cleared for that user whenever they change something.
 * No AI is called here.
 */
const STREAK_WINDOW_DAYS = 400;

/**
 * Day streak: days in a row on which you completed at least one activity (or your reading goal). Today doesn't
 * break it while it's still today. `before` is the run up to yesterday; the page adds today as you tick, at once.
 * Also each activity's own streak (scheduled days only, pauses skipped) for the top three.
 */
function streakOf(day: string, habits: Array<Parameters<typeof scheduleOf>[0] & { name: string }>, logs: Array<{ habitId: string; date: Date }>) {
  const byHabit = new Map<string, Set<string>>();
  const days = new Set<string>();
  for (const l of logs) {
    const d = dbDateToLocalDate(l.date);
    days.add(d);
    const set = byHabit.get(l.habitId) ?? new Set<string>();
    set.add(d);
    byHabit.set(l.habitId, set);
  }
  let before = 0;
  for (let d = addDays(day, -1); days.has(d); d = addDays(d, -1)) before++;
  let longest = 0, run = 0;
  for (let d = addDays(day, -STREAK_WINDOW_DAYS); d <= day; d = addDays(d, 1)) { run = days.has(d) ? run + 1 : 0; longest = Math.max(longest, run); }
  const oldest = addDays(day, -STREAK_WINDOW_DAYS);
  const activities = habits.map((h) => {
    const sched = scheduleOf(h);
    const window = { ...sched, startDate: sched.startDate < oldest ? oldest : sched.startDate };
    const done = byHabit.get(h.id) ?? new Set<string>();
    const doneBefore = [...done].filter((d) => d !== day);
    return { id: h.id, name: h.name, before: habitStreaks(window, doneBefore, day).current, longest: habitStreaks(window, done, day).longest, dueToday: isScheduledOn(day, sched) && !isPausedOn(day, sched.pauses) };
  }).filter((a) => a.before > 0 || a.longest > 0).sort((a, b) => b.before - a.before || b.longest - a.longest).slice(0, 5);
  return {
    before, longest, todayDone: days.has(day),
    last7: Array.from({ length: 7 }, (_, i) => { const d = addDays(day, i - 6); return { date: d, done: days.has(d) }; }),
    activities,
  };
}

export async function buildDashboard(userId: string, date?: string) {
  const ctx = await userContext(userId);
  const day = date ?? ctx.today;
  const dbd = localDateToDbDate(day);
  const [profile, prefs, meals, water, habits, week, walks, tasks, weight, events, classes, important, doneLogs] = await Promise.all([
    prisma.profile.findUnique({ where: { userId }, select: { name: true, heightCm: true, age: true } }),
    prisma.preferences.findUnique({ where: { userId }, select: { waterTargetMl: true, glassSizeMl: true, calorieTarget: true, proteinTargetG: true, stepsTarget: true } }),
    prisma.meal.findMany({ where: { userId, date: dbd }, include: { items: { select: { id: true, name: true, calories: true, proteinG: true, carbsG: true, fatG: true, fibreG: true } } }, orderBy: [{ eatenAt: 'asc' }, { createdAt: 'asc' }] }),
    prisma.waterLog.aggregate({ where: { userId, date: dbd }, _sum: { amountMl: true } }),
    prisma.habit.findMany({ where: { userId, archivedAt: null }, include: { pauses: true, logs: { where: { date: dbd } } }, orderBy: { createdAt: 'asc' } }),
    // Steps, walking distance, active energy and water for the last 7 days (a fixed number of queries).
    healthSeries(userId, addDays(day, -6), day, true),
    prisma.activitySession.findMany({ where: { userId, date: dbd }, orderBy: { startedAt: 'asc' }, select: { id: true, type: true, startedAt: true, durationMin: true, distanceKm: true, caloriesEst: true } }),
    prisma.task.findMany({ where: { userId, date: dbd, status: { not: 'POSTPONED' } }, orderBy: [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'asc' }], take: 30, select: { id: true, title: true, status: true, priority: true } }),
    prisma.bodyMetric.findFirst({ where: { userId, weightKg: { not: null } }, orderBy: { measuredAt: 'desc' }, select: { weightKg: true, measuredAt: true } }),
    // Today's timetable: calendar events, weekly classes and important dates.
    eventsInRange(userId, ctx.timeZone, day, day),
    classesInRange(userId, ctx.timeZone, day, day),
    importantDatesInRange(userId, ctx.timeZone, day, day),
    // Streaks: completed activity days in the last 400 days (one query, bounded).
    prisma.habitLog.findMany({ where: { userId, completed: true, date: { gte: localDateToDbDate(addDays(day, -STREAK_WINDOW_DAYS)), lte: dbd } }, select: { habitId: true, date: true } }),
  ]);
  const timetable = [...important, ...events, ...classes]
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start))
    .slice(0, 40)
    .map((e) => ({ key: e.key, kind: e.kind, title: e.title, start: e.start, end: e.end, allDay: e.allDay, location: e.location }));
  const todayHealth = week.at(-1)!;
  const due = habits.filter((h) => { if (h.paused) return false; const s = scheduleOf(h); return isScheduledOn(day, s) && !isPausedOn(day, s.pauses); });
  const reading = due.find(isReadingHabit) ?? null;
  const allItems = meals.flatMap((m) => m.items);
  let weather: (Weather & { error?: undefined }) | { error: string };
  try { weather = await weatherFor(userId); }
  catch (e) { weather = { error: e instanceof WeatherError ? e.message : 'Weather is unavailable right now.' }; }
  return {
    date: day,
    timeZone: ctx.timeZone,
    name: profile?.name ?? null,
    food: {
      slots: MEAL_SLOTS.map((slot) => {
        const ms = meals.filter((m) => m.slot === slot);
        return { slot, time: ms.find((m) => m.eatenAt)?.eatenAt?.toISOString() ?? null, planned: ms.some((m) => m.notes?.startsWith(FOOD_PLAN_MARK)), items: ms.flatMap((m) => m.items.map((i) => ({ id: i.id, name: i.name, calories: i.calories }))) };
      }).filter((s) => s.items.length),
      totals: allItems.length ? sumNutrients(allItems) : null,
      calorieTarget: prefs?.calorieTarget ?? null,
      proteinTargetG: prefs?.proteinTargetG ?? null,
    },
    water: { hasData: water._sum.amountMl !== null, consumedMl: water._sum.amountMl ?? 0, targetMl: prefs?.waterTargetMl ?? null, glassMl: prefs?.glassSizeMl ?? 250 },
    checklist: due.filter((h) => h !== reading).map((h) => ({ id: h.id, name: h.name, icon: h.icon, done: h.logs.some((l) => l.completed) })),
    /** Every activity you have (also ones not due today), so suggestions never repeat one. */
    habitNames: habits.map((h) => h.name),
    reading: reading ? { id: reading.id, name: reading.name, target: reading.targetCount, pages: reading.logs[0]?.count ?? 0 } : null,
    steps: {
      today: todayHealth.steps, target: prefs?.stepsTarget ?? null, km: todayHealth.walkKm, kcal: todayHealth.activeEnergyKcal, activeMinutes: todayHealth.activeMinutes,
      week: week.map((d) => ({ date: d.date, steps: d.steps })),
    },
    walking: {
      sessions: walks.map((w) => ({ id: w.id, type: w.type, start: w.startedAt.toISOString(), durationMin: w.durationMin, distanceKm: w.distanceKm, kcal: w.caloriesEst })),
      week: week.map((d) => ({ date: d.date, km: d.walkKm })),
    },
    tasks: tasks.map((t) => ({ id: t.id, title: t.title, done: t.status === 'COMPLETED', priority: t.priority })),
    health: {
      weightKg: weight?.weightKg ?? null,
      weighedAt: weight?.measuredAt.toISOString() ?? null,
      bmi: bmi(weight?.weightKg ?? null, profile?.heightCm ?? null, profile?.age ?? null),
      weekWaterMl: week.map((d) => ({ date: d.date, ml: d.waterMl })),
    },
    timetable,
    streak: streakOf(day, habits, doneLogs),
    weather,
  };
}
export type Dashboard = Awaited<ReturnType<typeof buildDashboard>>;

export function dashboardRouter() {
  const r = Router();
  r.get('/', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { date } = parse(z.object({ date: localDateSchema.optional() }), req.query);
    const { value, cached } = await swr(userCache, `${userId}:dash:${date ?? 'today'}`, { freshMs: 60_000, maxAgeMs: 30 * 60_000 }, () => buildDashboard(userId, date));
    res.setHeader('X-Cache', cached ? 'hit' : 'miss');
    res.json(value);
  }));

  // Weather on its own (Settings preview). Uses the same 4-hour cache as the dashboard.
  r.get('/weather', handler(async (req, res) => {
    try { res.json(await weatherFor(userIdOf(req))); }
    catch (e) { if (e instanceof WeatherError) throw new AppError(503, 'weather_unavailable', e.message); throw e; }
  }));
  return r;
}
