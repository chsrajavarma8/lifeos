import { DateTime } from 'luxon';
import type { Prisma } from '@prisma/client';
import {
  addDays, dbDateToLocalDate, freeSlots, hhmmToMin, isoWeekday, localDateToDbDate, minToHhmm, revisionMinutes, scheduleDay,
  dayWindow, type FixedItem, type FlexTask, type HabitItem, type Interval, type LocalDate, type MealItem, type ScheduleResult,
} from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { classesInRange, eventsInRange } from './calendar';
import { badRequest, conflict, notFound } from '../lib/errors';

const MEAL_LABELS: Record<string, [string, number]> = {
  breakfast: ['Breakfast', 30], morningSnack: ['Morning snack', 15], lunch: ['Lunch', 45], eveningSnack: ['Evening snack', 15], dinner: ['Dinner', 45],
};

/** Minutes from local midnight of `date` for an instant. */
export function minutesFrom(date: LocalDate, instant: Date | string, tz: string): number {
  const base = DateTime.fromISO(date, { zone: tz }).startOf('day');
  return Math.round(DateTime.fromJSDate(new Date(instant)).setZone(tz).diff(base, 'minutes').minutes);
}

export function instantAt(date: LocalDate, minutes: number, tz: string): Date {
  return DateTime.fromISO(date, { zone: tz }).startOf('day').plus({ minutes }).toJSDate();
}

/** Fixed (busy) items for a day: events, classes, work hours and the user's own manual blocks. */
export async function fixedItems(userId: string, tz: string, date: LocalDate, prefs: { workStart: string | null; workEnd: string | null; workDays: number[] } | null) {
  const [events, classes, manual] = await Promise.all([
    eventsInRange(userId, tz, date, date),
    classesInRange(userId, tz, date, date),
    prisma.planBlock.findMany({ where: { userId, date: localDateToDbDate(date), active: true, proposalId: null } }),
  ]);
  const items: FixedItem[] = [];
  for (const o of [...events, ...classes]) {
    if (o.allDay || !o.isBusy) continue;
    items.push({ start: Math.max(0, minutesFrom(date, o.start, tz)), end: Math.min(1440 + 360, minutesFrom(date, o.end, tz)), title: o.title, kind: o.kind === 'class' ? 'CLASS' : 'EVENT', refId: o.id });
  }
  for (const b of manual) items.push({ start: minutesFrom(date, b.startAt, tz), end: minutesFrom(date, b.endAt, tz), title: b.title, kind: 'PERSONAL', refId: b.id });
  if (prefs?.workStart && prefs.workEnd && prefs.workDays.includes(isoWeekday(date)) && !classes.length) {
    items.push({ start: hhmmToMin(prefs.workStart), end: hhmmToMin(prefs.workEnd), title: 'College / work', kind: 'WORK' });
  }
  return items.filter((i) => i.end > i.start);
}

/** Free time on a day inside waking hours (used by the planner, missed tasks and the AI assistant). */
export async function freeTimeOn(userId: string, tz: string, date: LocalDate, minLen = 15) {
  const prefs = await prisma.preferences.findUnique({ where: { userId } });
  const fixed = await fixedItems(userId, tz, date, prefs);
  const planned = await prisma.planBlock.findMany({ where: { userId, date: localDateToDbDate(date), active: true, proposalId: { not: null } } });
  const busy: Interval[] = [...fixed, ...planned.map((b) => ({ start: minutesFrom(date, b.startAt, tz), end: minutesFrom(date, b.endAt, tz) }))];
  const window = dayWindow(prefs?.wakeTime, prefs?.sleepTime);
  const slots = freeSlots(busy, window, minLen);
  return { window, slots, freeMinutes: slots.reduce((s, x) => s + x.end - x.start, 0), assumedHours: !prefs?.wakeTime || !prefs?.sleepTime };
}

interface DayPlan { date: LocalDate; result: ScheduleResult }

/** Build a DAY or WEEK plan proposal. Nothing becomes active until the user approves it. */
export async function createProposal(userId: string, tz: string, kind: 'DAY' | 'WEEK', start: LocalDate, now = new Date()) {
  const today = DateTime.fromJSDate(now).setZone(tz).toISODate()!;
  if (start < today) throw badRequest('Plans can only be made for today or later');
  const days = kind === 'DAY' ? [start] : Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const end = days.at(-1)!;
  const prefs = await prisma.preferences.findUnique({ where: { userId } });

  const [tasks, exams, assignments, habits, routines] = await Promise.all([
    prisma.task.findMany({ where: { userId, status: { in: ['NOT_STARTED', 'IN_PROGRESS'] }, OR: [{ date: null }, { date: { gte: localDateToDbDate(start), lte: localDateToDbDate(end) } }] }, orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }] }),
    prisma.exam.findMany({ where: { userId, date: { gte: localDateToDbDate(start), lte: localDateToDbDate(addDays(end, 14)) } } }),
    prisma.assignment.findMany({ where: { userId, status: { in: ['NOT_STARTED', 'IN_PROGRESS'] }, dueAt: { gte: now, lte: DateTime.fromISO(end, { zone: tz }).plus({ days: 3 }).toJSDate() } } }),
    prisma.habit.findMany({ where: { userId, paused: false, archivedAt: null } }),
    prisma.routine.findMany({ where: { userId } }),
  ]);

  // Spread a weekly workout target over the week when there's no routine schedule; others are rest days.
  const workoutDays = new Set<number>(routines.flatMap((r) => r.daysOfWeek));
  if (workoutDays.size === 0 && prefs?.weeklyWorkoutsTarget) {
    const spread = [[], [3], [1, 4], [1, 3, 5], [1, 2, 4, 5], [1, 2, 3, 5, 6], [1, 2, 3, 4, 5, 6]][Math.min(6, prefs.weeklyWorkoutsTarget)] ?? [];
    spread.forEach((d) => workoutDays.add(d));
  }

  const undated = tasks.filter((t) => !t.date);
  const plans: DayPlan[] = [];
  for (const date of days) {
    const wd = isoWeekday(date);
    const fixed = await fixedItems(userId, tz, date, prefs);
    const meals: MealItem[] = Object.entries((prefs?.mealTimes as Record<string, string> | null) ?? {})
      .filter(([k, v]) => v && MEAL_LABELS[k])
      .map(([k, v]) => ({ time: hhmmToMin(v), title: MEAL_LABELS[k]![0], durationMin: MEAL_LABELS[k]![1] }));
    const dayTasks: FlexTask[] = tasks
      .filter((t) => t.date && dbDateToLocalDate(t.date) === date)
      .map((t) => ({ refId: t.id, title: t.title, minutes: t.estimateMin ?? 30, priority: t.priority, topRank: t.topRank, dueDate: t.dueAt ? DateTime.fromJSDate(t.dueAt).setZone(tz).toISODate() : null }));
    // Undated tasks are offered to the earliest day with room; whatever is left moves on to the next day.
    const pool: FlexTask[] = undated.map((t) => ({ refId: t.id, title: t.title, minutes: t.estimateMin ?? 30, priority: t.priority, topRank: null, dueDate: t.dueAt ? DateTime.fromJSDate(t.dueAt).setZone(tz).toISODate() : null }));
    const assignTasks: FlexTask[] = assignments
      .filter((a) => DateTime.fromJSDate(a.dueAt).setZone(tz).toISODate()! >= date)
      .map((a) => ({ refId: `assignment:${a.id}`, title: `Assignment: ${a.title}`, minutes: Math.min(120, a.estimateMin ?? 60), priority: 1, dueDate: DateTime.fromJSDate(a.dueAt).setZone(tz).toISODate() }));
    const revision = exams
      .map((x) => ({ refId: `exam:${x.id}`, title: `Revise: ${x.title}`, minutes: revisionMinutes(date, dbDateToLocalDate(x.date)), examDate: dbDateToLocalDate(x.date) }))
      .filter((r) => r.minutes > 0);
    const routine = routines.find((r) => r.daysOfWeek.includes(wd));
    const exercise = workoutDays.has(wd)
      ? { title: routine ? `Workout: ${routine.name}` : 'Workout', minutes: 60, preferredStart: prefs?.preferredWorkoutTime ? hhmmToMin(prefs.preferredWorkoutTime) : null, refId: routine?.id }
      : null;
    const habitItems: HabitItem[] = habits.filter((h) => h.daysOfWeek.includes(wd) && dbDateToLocalDate(h.startDate) <= date).map((h) => ({ refId: `habit:${h.id}`, title: h.name, minutes: 15 }));
    const notBefore = date === today ? Math.ceil(minutesFrom(date, now, tz) / 15) * 15 : undefined;

    const result = scheduleDay({
      date, wakeTime: prefs?.wakeTime, sleepTime: prefs?.sleepTime, fixed, meals, revision,
      tasks: [...assignTasks, ...dayTasks, ...pool], exercise, habits: habitItems, notBefore,
    });
    const placed = new Set(result.blocks.map((b) => b.refId).filter(Boolean));
    for (let i = undated.length - 1; i >= 0; i--) if (placed.has(undated[i]!.id)) undated.splice(i, 1);
    // Undated tasks not placed today are not "unscheduled" yet: they move on to the next day.
    if (date !== end) result.unscheduled = result.unscheduled.filter((u) => !undated.some((t) => t.id === u.refId));
    plans.push({ date, result });
  }

  const payload = {
    kind,
    assumedHours: !prefs?.wakeTime || !prefs?.sleepTime,
    days: plans.map((p) => ({
      date: p.date,
      wakingMinutes: p.result.wakingMinutes,
      freeMinutes: p.result.freeMinutes,
      blocks: p.result.blocks.filter((b) => b.kind !== 'SLEEP').map((b) => ({ start: minToHhmm(b.start), end: minToHhmm(b.end), startMin: b.start, endMin: b.end, kind: b.kind, title: b.title, locked: b.locked, refId: b.refId ?? null })),
      unscheduled: p.result.unscheduled,
    })),
  };

  return prisma.$transaction(async (tx) => {
    await tx.planProposal.updateMany({
      where: { userId, status: 'PENDING', rangeStart: { lte: localDateToDbDate(end) }, rangeEnd: { gte: localDateToDbDate(start) } },
      data: { status: 'SUPERSEDED', decidedAt: new Date() },
    });
    const proposal = await tx.planProposal.create({
      data: {
        userId, kind: kind === 'DAY' ? 'DAY_PLAN' : 'WEEK_PLAN', origin: 'SCHEDULER', title: kind === 'DAY' ? `Plan for ${start}` : `Week from ${start}`,
        rangeStart: localDateToDbDate(start), rangeEnd: localDateToDbDate(end), payload: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
      },
    });
    const rows: Prisma.PlanBlockCreateManyInput[] = [];
    for (const p of plans) {
      for (const b of p.result.blocks) {
        if (b.locked) continue; // fixed items already live in the calendar
        const taskId = b.refId && !b.refId.includes(':') && tasks.some((t) => t.id === b.refId) ? b.refId : null;
        rows.push({ userId, proposalId: proposal.id, active: false, date: localDateToDbDate(p.date), startAt: instantAt(p.date, b.start, tz), endAt: instantAt(p.date, b.end, tz), kind: b.kind, title: b.title, taskId, source: 'manual' });
      }
    }
    if (rows.length) await tx.planBlock.createMany({ data: rows });
    return proposal;
  });
}

/** Approve: replace previously approved generated blocks in the range with this proposal's blocks. */
export async function approveProposal(userId: string, id: string) {
  return prisma.$transaction(async (tx) => {
    const p = await tx.planProposal.findFirst({ where: { id, userId } });
    if (!p) throw notFound('Proposal');
    if (p.status !== 'PENDING') throw conflict(`This proposal is already ${p.status.toLowerCase()}`);
    if (p.kind === 'DAY_PLAN' || p.kind === 'WEEK_PLAN' || p.kind === 'ONBOARDING_WEEK') {
      await tx.planBlock.deleteMany({ where: { userId, active: true, locked: false, proposalId: { not: null }, date: { gte: p.rangeStart, lte: p.rangeEnd } } });
      await tx.planBlock.updateMany({ where: { userId, proposalId: id }, data: { active: true } });
    }
    return tx.planProposal.update({ where: { id }, data: { status: 'APPROVED', decidedAt: new Date() } });
  });
}

/** Reject a check that a new/moved block does not overlap other active blocks. */
export async function assertNoOverlap(userId: string, startAt: Date, endAt: Date, exceptId?: string) {
  const clash = await prisma.planBlock.findFirst({
    where: { userId, active: true, id: exceptId ? { not: exceptId } : undefined, startAt: { lt: endAt }, endAt: { gt: startAt } },
  });
  if (clash) throw conflict(`That time overlaps “${clash.title}”. Pick another time.`);
}
