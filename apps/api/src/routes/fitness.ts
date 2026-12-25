import { Router } from 'express';
import { z } from 'zod';
import { DateTime } from 'luxon';
import {
  MET, addDays, dbDateToLocalDate, estimateCalories, exerciseCreateSchema, generateWorkoutPlan, isNewRecord, isoWeekday, localDateSchema,
  localDateToDbDate, missingPlanInputs, personalRecords, routineCreateSchema, routineUpdateSchema, setCreateSchema, setUpdateSchema,
  workoutCreateSchema, workoutUpdateSchema, zonedDateTime, type ExerciseCategory, type PlanInputs, type WorkoutPlan,
} from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { crudRouter, pick } from '../lib/crud';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { badRequest, notFound } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { toJson } from '../lib/serialize';
import { ensureLibrary } from '../seed/library';
import { latestWeight } from '../services/daily';

const dbd = (d: string) => localDateToDbDate(d);
const PLAN_NOTE = 'Created from your approved workout plan.';

/** Exercises visible to a user: the built-in library plus their own. */
const visibleExercise = (userId: string) => ({ OR: [{ userId: null }, { userId }] });

async function assertExercise(userId: string, exerciseId: string) {
  const ex = await prisma.exercise.findFirst({ where: { id: exerciseId, ...visibleExercise(userId) }, select: { id: true } });
  if (!ex) throw badRequest('Some fields need attention', { fields: { exerciseId: 'Exercise not found' } });
}

async function ownedWorkout(userId: string, id: string) {
  const w = await prisma.workout.findFirst({ where: { id, userId } });
  if (!w) throw notFound('Workout');
  return w;
}

/** Previous bests for an exercise from completed workouts, excluding one workout (the one being logged). */
async function bestsFor(userId: string, exerciseId: string, excludeSetId?: string) {
  const sets = await prisma.workoutSet.findMany({
    where: { userId, exerciseId, completed: true, workout: { status: 'COMPLETED' }, ...(excludeSetId ? { id: { not: excludeSetId } } : {}) },
    include: { workout: { select: { date: true } } },
  });
  return personalRecords(sets.map((s) => ({ ...s, date: dbDateToLocalDate(s.workout.date) }))).get(exerciseId);
}

async function planInputs(userId: string): Promise<PlanInputs> {
  const p = await prisma.preferences.findUnique({ where: { userId } });
  return {
    fitnessLevel: p?.fitnessLevel ?? null, fitnessGoal: p?.fitnessGoal ?? null, equipment: p?.equipment ?? [], gymAccess: p?.gymAccess ?? null,
    experience: p?.experience ?? null, recoveryNeeds: p?.recoveryNeeds ?? null, weeklyWorkoutsTarget: p?.weeklyWorkoutsTarget ?? null,
    healthConsiderations: p?.healthConsiderations ?? null,
  };
}

export function fitnessRouter() {
  const r = Router();

  // ── Exercise library ──
  r.get('/exercises', handler(async (req, res) => {
    const userId = userIdOf(req);
    await ensureLibrary();
    const q = parse(z.object({ category: z.string().optional(), q: z.string().max(80).optional() }), req.query);
    const rows = await prisma.exercise.findMany({
      where: {
        ...visibleExercise(userId),
        ...(q.category ? { category: q.category as ExerciseCategory } : {}),
        ...(q.q ? { name: { contains: q.q, mode: 'insensitive' as const } } : {}),
      },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
    res.json(rows.map((e) => ({ ...(toJson(e) as object), builtIn: e.userId === null })));
  }));
  r.post('/exercises', handler(async (req, res) => {
    const userId = userIdOf(req);
    const input = parse(exerciseCreateSchema, req.body);
    const row = await prisma.exercise.create({ data: { ...input, userId } });
    res.status(201).json(toJson(row));
  }));
  r.delete('/exercises/:id', handler(async (req, res) => {
    // Only your own exercises; built-in rows have userId null and never match.
    const { count } = await prisma.exercise.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!count) throw notFound('Exercise');
    res.status(204).end();
  }));

  // ── Routines ──
  r.get('/routines', handler(async (req, res) => {
    const rows = await prisma.routine.findMany({
      where: { userId: userIdOf(req) },
      include: { exercises: { orderBy: { position: 'asc' }, include: { exercise: true } } },
      orderBy: { createdAt: 'asc' },
    });
    res.json(toJson(rows));
  }));
  r.get('/routines/:id', handler(async (req, res) => {
    const row = await prisma.routine.findFirst({
      where: { id: String(req.params.id), userId: userIdOf(req) },
      include: { exercises: { orderBy: { position: 'asc' }, include: { exercise: true } } },
    });
    if (!row) throw notFound('Routine');
    res.json(toJson(row));
  }));
  const writeRoutine = async (userId: string, id: string | null, input: z.infer<typeof routineUpdateSchema>) => {
    for (const e of input.exercises ?? []) await assertExercise(userId, e.exerciseId);
    return prisma.$transaction(async (tx) => {
      const data = pick({ name: input.name, notes: input.notes, daysOfWeek: input.daysOfWeek });
      const routine = id
        ? await tx.routine.update({ where: { id }, data })
        : await tx.routine.create({ data: { userId, name: input.name!, notes: input.notes ?? null, daysOfWeek: input.daysOfWeek ?? [] } });
      if (input.exercises) {
        await tx.routineExercise.deleteMany({ where: { routineId: routine.id } });
        await tx.routineExercise.createMany({ data: input.exercises.map((e, i) => ({ ...e, userId, routineId: routine.id, position: i })) });
      }
      return tx.routine.findUnique({ where: { id: routine.id }, include: { exercises: { orderBy: { position: 'asc' }, include: { exercise: true } } } });
    });
  };
  r.post('/routines', handler(async (req, res) => {
    const userId = userIdOf(req);
    res.status(201).json(toJson(await writeRoutine(userId, null, parse(routineCreateSchema, req.body))));
  }));
  r.patch('/routines/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const id = String(req.params.id);
    if (!(await prisma.routine.findFirst({ where: { id, userId }, select: { id: true } }))) throw notFound('Routine');
    res.json(toJson(await writeRoutine(userId, id, parse(routineUpdateSchema, req.body))));
  }));
  r.delete('/routines/:id', handler(async (req, res) => {
    const { count } = await prisma.routine.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!count) throw notFound('Routine');
    res.status(204).end();
  }));

  // ── Workouts ──
  r.get('/workouts/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const w = await prisma.workout.findFirst({
      where: { id: String(req.params.id), userId },
      include: { sets: { orderBy: [{ setIndex: 'asc' }], include: { exercise: true } }, routine: { include: { exercises: { orderBy: { position: 'asc' } } } } },
    });
    if (!w) throw notFound('Workout');
    // Previous bests per exercise, so the UI can show targets and flag records.
    const ids = [...new Set(w.sets.map((s) => s.exerciseId))];
    const bests = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, (await bestsFor(userId, id)) ?? null])));
    const restByExercise = Object.fromEntries((w.routine?.exercises ?? []).map((e) => [e.exerciseId, e.restSec]));
    res.json({ ...(toJson(w) as object), bests, restByExercise });
  }));

  /** Start a workout. From a routine, its target sets are pre-filled (not completed yet). */
  r.post('/workouts', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(workoutCreateSchema, req.body);
    if (input.date > addDays(ctx.today, 60)) throw badRequest('Choose a date within the next two months');
    const routine = input.routineId
      ? await prisma.routine.findFirst({ where: { id: input.routineId, userId: ctx.userId }, include: { exercises: { orderBy: { position: 'asc' } } } })
      : null;
    if (input.routineId && !routine) throw badRequest('Some fields need attention', { fields: { routineId: 'Not found' } });
    if (input.isRestDay) {
      const existing = await prisma.workout.findFirst({ where: { userId: ctx.userId, date: dbd(input.date), isRestDay: true } });
      if (existing) return void res.status(200).json(toJson(existing));
    }
    const w = await prisma.workout.create({
      data: {
        userId: ctx.userId, date: dbd(input.date), routineId: routine?.id ?? null,
        title: input.isRestDay ? 'Rest day' : input.title ?? routine?.name ?? 'Workout',
        isRestDay: input.isRestDay, status: input.isRestDay ? 'COMPLETED' : input.status,
        startedAt: input.startTime ? zonedDateTime(input.date, input.startTime, ctx.timeZone) : input.date === ctx.today ? new Date() : null,
        durationMin: input.durationMin ?? null, notes: input.notes ?? null, source: 'manual',
        sets: routine && !input.isRestDay ? {
          create: routine.exercises.flatMap((e) => Array.from({ length: e.targetSets ?? 3 }, (_, i) => ({
            userId: ctx.userId, exerciseId: e.exerciseId, setIndex: e.position * 100 + i,
            reps: e.targetReps, weightKg: e.targetWeightKg, durationSec: e.targetDurationSec, completed: false,
          }))),
        } : undefined,
      },
    });
    res.status(201).json(toJson(w));
  }));

  r.patch('/workouts/:id', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const w = await ownedWorkout(ctx.userId, String(req.params.id));
    const input = parse(workoutUpdateSchema, req.body);
    const data: Record<string, unknown> = pick(input);
    if (input.status === 'COMPLETED' && w.status !== 'COMPLETED') {
      // Unticked planned sets are dropped so they don't count as records.
      await prisma.workoutSet.deleteMany({ where: { workoutId: w.id, completed: false } });
      const minutes = input.durationMin ?? w.durationMin ?? (w.startedAt ? Math.max(1, Math.min(600, Math.round((Date.now() - w.startedAt.getTime()) / 60000))) : null);
      data.durationMin = minutes;
      data.caloriesEst = minutes && !w.isRestDay ? estimateCalories(MET.STRENGTH, await latestWeight(ctx.userId), minutes) : null;
    }
    res.json(toJson(await prisma.workout.update({ where: { id: w.id }, data })));
  }));

  r.post('/workouts/:id/sets', handler(async (req, res) => {
    const userId = userIdOf(req);
    const w = await ownedWorkout(userId, String(req.params.id));
    if (w.isRestDay) throw badRequest('A rest day has no sets');
    const input = parse(setCreateSchema, req.body);
    await assertExercise(userId, input.exerciseId);
    const last = await prisma.workoutSet.findFirst({ where: { workoutId: w.id, exerciseId: input.exerciseId }, orderBy: { setIndex: 'desc' } });
    const lastAny = await prisma.workoutSet.findFirst({ where: { workoutId: w.id }, orderBy: { setIndex: 'desc' } });
    const setIndex = last ? last.setIndex + 1 : lastAny ? (Math.floor(lastAny.setIndex / 100) + 1) * 100 : 0;
    const prev = await bestsFor(userId, input.exerciseId);
    const row = await prisma.workoutSet.create({ data: { ...input, userId, workoutId: w.id, setIndex } });
    res.status(201).json({ ...(toJson(row) as object), newRecord: input.completed && isNewRecord(prev, row) });
  }));

  r.patch('/sets/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const s = await prisma.workoutSet.findFirst({ where: { id: String(req.params.id), userId } });
    if (!s) throw notFound('Set');
    const input = parse(setUpdateSchema, req.body);
    const row = await prisma.workoutSet.update({ where: { id: s.id }, data: pick(input) });
    const prev = await bestsFor(userId, s.exerciseId, s.id);
    res.json({ ...(toJson(row) as object), newRecord: row.completed && isNewRecord(prev, row) });
  }));
  r.delete('/sets/:id', handler(async (req, res) => {
    const { count } = await prisma.workoutSet.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!count) throw notFound('Set');
    res.status(204).end();
  }));

  // ── Summary, records ──
  r.get('/summary', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const q = parse(z.object({ date: localDateSchema.optional() }), req.query);
    const day = q.date ?? ctx.today;
    const weekStart = addDays(day, 1 - isoWeekday(day));
    const [week, prefs, recent, routines] = await Promise.all([
      prisma.workout.findMany({ where: { userId: ctx.userId, date: { gte: dbd(weekStart), lte: dbd(addDays(weekStart, 6)) } }, orderBy: { date: 'asc' } }),
      prisma.preferences.findUnique({ where: { userId: ctx.userId } }),
      prisma.workout.findMany({ where: { userId: ctx.userId }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 15, include: { _count: { select: { sets: true } } } }),
      prisma.routine.findMany({ where: { userId: ctx.userId }, select: { id: true, name: true, daysOfWeek: true } }),
    ]);
    const done = week.filter((w) => w.status === 'COMPLETED' && !w.isRestDay).length;
    res.json({
      weekStart,
      target: prefs?.weeklyWorkoutsTarget ?? null,
      doneThisWeek: done,
      restDaysThisWeek: week.filter((w) => w.isRestDay).length,
      inProgress: toJson(week.concat(recent).find((w) => w.status === 'PLANNED' && !w.isRestDay && dbDateToLocalDate(w.date) <= ctx.today) ?? null),
      todaysRoutines: routines.filter((r2) => r2.daysOfWeek.includes(isoWeekday(day))),
      recent: toJson(recent),
    });
  }));

  r.get('/records', handler(async (req, res) => {
    const userId = userIdOf(req);
    const sets = await prisma.workoutSet.findMany({
      where: { userId, completed: true, workout: { status: 'COMPLETED' } },
      include: { workout: { select: { date: true } }, exercise: { select: { name: true, category: true } } },
    });
    const names = new Map(sets.map((s) => [s.exerciseId, s.exercise]));
    const prs = personalRecords(sets.map((s) => ({ ...s, date: dbDateToLocalDate(s.workout.date) })));
    res.json([...prs.values()].map((p) => ({ ...p, name: names.get(p.exerciseId)?.name, category: names.get(p.exerciseId)?.category })).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')));
  }));

  /** Exercise history for progress charts. */
  r.get('/exercises/:id/history', handler(async (req, res) => {
    const userId = userIdOf(req);
    const sets = await prisma.workoutSet.findMany({
      where: { userId, exerciseId: String(req.params.id), completed: true, workout: { status: 'COMPLETED' } },
      include: { workout: { select: { date: true } } },
    });
    const byDay = new Map<string, { date: string; topWeightKg: number | null; totalReps: number; volumeKg: number }>();
    for (const s of sets) {
      const d = dbDateToLocalDate(s.workout.date);
      const cur = byDay.get(d) ?? { date: d, topWeightKg: null, totalReps: 0, volumeKg: 0 };
      if (s.weightKg !== null) cur.topWeightKg = Math.max(cur.topWeightKg ?? 0, s.weightKg);
      cur.totalReps += s.reps ?? 0;
      cur.volumeKg += (s.reps ?? 0) * (s.weightKg ?? 0);
      byDay.set(d, cur);
    }
    res.json([...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)));
  }));

  // ── Plan proposals (need approval before routines are created) ──
  r.get('/plan/requirements', handler(async (req, res) => {
    res.json({ missing: missingPlanInputs(await planInputs(userIdOf(req))) });
  }));
  r.post('/plan/propose', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const inputs = await planInputs(ctx.userId);
    const missing = missingPlanInputs(inputs);
    if (missing.length) throw badRequest('A workout plan needs a few more answers first', { missing });
    await ensureLibrary();
    const library = await prisma.exercise.findMany({ where: visibleExercise(ctx.userId) });
    const plan = generateWorkoutPlan(inputs, library);
    await prisma.planProposal.updateMany({ where: { userId: ctx.userId, kind: 'WORKOUT_PLAN', status: 'PENDING' }, data: { status: 'SUPERSEDED', decidedAt: new Date() } });
    const weekStart = addDays(ctx.today, 8 - isoWeekday(ctx.today));
    const p = await prisma.planProposal.create({
      data: {
        userId: ctx.userId, kind: 'WORKOUT_PLAN', origin: 'SCHEDULER', title: `Workout plan: ${plan.daysPerWeek} sessions a week`,
        summary: plan.notes[0], rangeStart: dbd(weekStart), rangeEnd: dbd(addDays(weekStart, 6)), payload: JSON.parse(JSON.stringify(plan)),
      },
    });
    res.status(201).json(toJson(p));
  }));
  r.get('/plan/proposal', handler(async (req, res) => {
    const p = await prisma.planProposal.findFirst({ where: { userId: userIdOf(req), kind: 'WORKOUT_PLAN', status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
    res.json(p ? toJson(p) : null);
  }));
  r.post('/plan/proposals/:id/approve', handler(async (req, res) => {
    const userId = userIdOf(req);
    const p = await prisma.planProposal.findFirst({ where: { id: String(req.params.id), userId, kind: 'WORKOUT_PLAN' } });
    if (!p) throw notFound('Proposal');
    if (p.status !== 'PENDING') throw badRequest('This proposal was already decided');
    const plan = p.payload as unknown as WorkoutPlan;
    const visible = new Set((await prisma.exercise.findMany({ where: visibleExercise(userId), select: { id: true } })).map((e) => e.id));
    const created = await prisma.$transaction(async (tx) => {
      // Replace routines that came from an earlier approved plan; routines you made yourself are kept.
      await tx.routine.deleteMany({ where: { userId, notes: PLAN_NOTE } });
      const ids: string[] = [];
      for (const day of plan.days.filter((d) => !d.rest)) {
        const weekdayName = DateTime.fromObject({ weekday: day.weekday as 1 }).toFormat('cccc');
        const r2 = await tx.routine.create({
          data: {
            userId, name: `${day.title} · ${weekdayName}`, notes: PLAN_NOTE, daysOfWeek: [day.weekday], source: 'manual',
            exercises: {
              create: day.exercises.filter((e) => visible.has(e.exerciseId)).map((e, i) => ({
                userId, exerciseId: e.exerciseId, position: i, targetSets: e.sets, targetReps: e.reps, targetDurationSec: e.durationSec, restSec: e.restSec,
              })),
            },
          },
        });
        ids.push(r2.id);
      }
      await tx.planProposal.update({ where: { id: p.id }, data: { status: 'APPROVED', decidedAt: new Date() } });
      return ids;
    });
    res.json({ ok: true, routines: created.length });
  }));
  r.post('/plan/proposals/:id/reject', handler(async (req, res) => {
    const { count } = await prisma.planProposal.updateMany({ where: { id: String(req.params.id), userId: userIdOf(req), kind: 'WORKOUT_PLAN', status: 'PENDING' }, data: { status: 'REJECTED', decidedAt: new Date() } });
    if (!count) throw notFound('Proposal');
    res.json({ ok: true });
  }));

  // Plain list/delete of workouts (by date range) via the CRUD factory.
  r.use('/workouts', crudRouter({
    model: 'workout', create: workoutUpdateSchema, update: workoutUpdateSchema, rangeField: 'date', orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    toData: (input) => pick(input),
  }));
  return r;
}
