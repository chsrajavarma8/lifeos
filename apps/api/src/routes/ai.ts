import { Router } from 'express';
import { z } from 'zod';
import { DateTime, addDays, localDateSchema, localDateToDbDate } from '@lifeos/shared';
import { classesInRange, eventsInRange } from '../services/calendar';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { AppError, notFound } from '../lib/errors';
import { logger } from '../lib/logger';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { AiError, HOSTED_NO_OLLAMA, MIN_PLAN_KCAL, isHosted, askJson, foodPlanSchema, mealEstimateSchema, polishThought, suggestionsSchema } from '../services/ai';
import { OllamaError, ollamaModels } from '../services/ollama';
import { resolveSecret } from '../services/secrets';
import { healthSeries } from '../services/daily';

const aiErr = (e: unknown): never => { if (e instanceof AiError) throw new AppError(503, 'ai_unavailable', e.message); throw e; };

const noteJson = (n: { id: string; body: string; polished: string | null; summary: string | null; mood: string | null; aiStatus: string; aiModel: string | null; aiError: string | null; createdAt: Date }) =>
  ({ id: n.id, body: n.body, polished: n.polished, summary: n.summary, mood: n.mood, aiStatus: n.aiStatus, aiModel: n.aiModel, aiError: n.aiError, createdAt: n.createdAt.toISOString() });

/** Runs the local model on a note and stores the result. Never throws. */
export async function processNote(userId: string, id: string) {
  const note = await prisma.thoughtNote.findFirst({ where: { id, userId } });
  if (!note) return;
  try {
    const r = await polishThought(userId, note.body);
    // updateMany: the note may have been deleted while the model was writing.
    await prisma.thoughtNote.updateMany({ where: { id, userId }, data: { polished: r.data.polished, summary: r.data.summary, mood: r.data.mood.toLowerCase(), aiStatus: 'DONE', aiModel: r.model, aiError: null } });
  } catch (e) {
    const msg = e instanceof AiError ? e.message : 'Summary failed.';
    if (!(e instanceof AiError)) logger.error({ err: (e as Error).name }, 'note processing failed');
    await prisma.thoughtNote.updateMany({ where: { id, userId }, data: { aiStatus: 'FAILED', aiError: msg } }).catch(() => undefined);
  }
}

/** "Clear your mind": write a thought; it can be read or deleted, never edited. */
export function notesRouter() {
  const r = Router();
  r.get('/', handler(async (req, res) => {
    const rows = await prisma.thoughtNote.findMany({ where: { userId: userIdOf(req) }, orderBy: { createdAt: 'desc' }, take: 200 });
    res.json(rows.map(noteJson));
  }));
  r.post('/', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { body } = parse(z.object({ body: z.string().trim().min(3, 'Write at least a few words').max(8000) }), req.body);
    const note = await prisma.thoughtNote.create({ data: { userId, body } });
    // On Vercel a function may be frozen once it has answered, so the write-up is done before replying.
    // On the laptop it runs in the background and the page polls for it.
    if (process.env.VERCEL) {
      await processNote(userId, note.id);
      res.status(201).json(noteJson(await prisma.thoughtNote.findUniqueOrThrow({ where: { id: note.id } })));
      return;
    }
    res.status(201).json(noteJson(note));
    processNote(userId, note.id).catch((e: unknown) => logger.error({ err: (e as Error).name }, 'note processing crashed'));
  }));
  r.get('/:id', handler(async (req, res) => {
    const n = await prisma.thoughtNote.findFirst({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!n) throw notFound('Note');
    res.json(noteJson(n));
  }));
  r.post('/:id/retry', handler(async (req, res) => {
    const userId = userIdOf(req);
    const n = await prisma.thoughtNote.findFirst({ where: { id: String(req.params.id), userId } });
    if (!n) throw notFound('Note');
    await prisma.thoughtNote.update({ where: { id: n.id }, data: { aiStatus: 'PENDING', aiError: null } });
    await processNote(userId, n.id);
    res.json(noteJson((await prisma.thoughtNote.findUniqueOrThrow({ where: { id: n.id } }))));
  }));
  r.delete('/:id', handler(async (req, res) => {
    const del = await prisma.thoughtNote.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (del.count === 0) throw notFound('Note');
    res.status(204).end();
  }));
  return r;
}

export function aiRouter() {
  const r = Router();

  r.get('/status', handler(async (req, res) => {
    const userId = userIdOf(req);
    const prefs = await prisma.preferences.findUnique({ where: { userId } });
    let models: string[] = [];
    let ollamaError: string | null = null;
    // Hosted: don't even try; the laptop's Ollama isn't reachable from Vercel.
    if (isHosted()) ollamaError = HOSTED_NO_OLLAMA;
    else try { models = await ollamaModels(); } catch (e) { ollamaError = e instanceof OllamaError ? e.message : 'Ollama is not available.'; }
    const g = await resolveSecret(userId, 'GEMINI');
    res.json({
      hosted: isHosted(),
      ollama: { running: ollamaError === null, error: ollamaError, models, model: prefs?.ollamaModel && models.includes(prefs.ollamaModel) ? prefs.ollamaModel : models[0] ?? null },
      gemini: { configured: g.secret !== null, consent: Boolean(prefs?.aiConsentAt), excludeHealth: prefs?.aiExcludeHealth ?? false },
    });
  }));

  r.put('/ollama', handler(async (req, res) => {
    const { model } = parse(z.object({ model: z.string().trim().min(1).max(100) }), req.body);
    let models: string[];
    try { models = await ollamaModels(); } catch (e) { return aiErr(e instanceof OllamaError ? new AiError(e.message) : e); }
    if (!models.includes(model)) throw new AppError(400, 'validation_error', 'That model is not installed in Ollama.', { fields: { model: 'Not installed' } });
    await prisma.preferences.upsert({ where: { userId: userIdOf(req) }, create: { userId: userIdOf(req), ollamaModel: model }, update: { ollamaModel: model } });
    res.json({ model });
  }));

  r.post('/consent', handler(async (req, res) => {
    const { allow } = parse(z.object({ allow: z.boolean() }), req.body);
    const userId = userIdOf(req);
    const aiConsentAt = allow ? new Date() : null;
    await prisma.preferences.upsert({ where: { userId }, create: { userId, aiConsentAt }, update: { aiConsentAt } });
    res.json({ consent: allow });
  }));

  r.post('/suggestions', handler(async (req, res) => {
    const { area } = parse(z.object({ area: z.enum(['general', 'health']) }), req.body);
    const ctx = await userContext(userIdOf(req));
    const from = addDays(ctx.today, -6);
    const [series, tasks, habitLogs, habits] = await Promise.all([
      healthSeries(ctx.userId, from, ctx.today, true),
      prisma.task.findMany({ where: { userId: ctx.userId, date: { gte: localDateToDbDate(from), lte: localDateToDbDate(ctx.today) } }, select: { status: true } }),
      prisma.habitLog.count({ where: { userId: ctx.userId, completed: true, date: { gte: localDateToDbDate(from) } } }),
      prisma.habit.findMany({ where: { userId: ctx.userId, archivedAt: null }, select: { name: true, targetCount: true } }),
    ]);
    const avg = (xs: Array<number | null>) => { const v = xs.filter((x): x is number => x !== null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
    const facts = {
      lastSevenDays: {
        tasksPlanned: tasks.length, tasksDone: tasks.filter((t) => t.status === 'COMPLETED').length,
        habits: habits.map((h) => h.name), habitCheckIns: habitLogs,
        waterMlAvg: avg(series.map((d) => d.waterMl)), stepsAvg: avg(series.map((d) => d.steps)),
        activeEnergyKcalAvg: avg(series.map((d) => d.activeEnergyKcal)), workouts: series.reduce((a, d) => a + (d.workouts ?? 0), 0),
        moodAvgOutOf5: avg(series.map((d) => d.mood)), energyAvgOutOf5: avg(series.map((d) => d.energy)),
      },
    };
    const task = area === 'health'
      ? 'Give up to 4 gentle, specific suggestions for water, walking, movement and food habits for the coming week, based on these numbers. Missing numbers mean no data, not zero; suggest logging them instead.'
      : 'Give up to 4 specific, encouraging suggestions to plan the coming week better: tasks, habits, focus and rest. Base them on these numbers. Missing numbers mean no data.';
    try {
      const r2 = await askJson(ctx.userId, area === 'health' ? 'health' : 'general', task, JSON.stringify(facts), suggestionsSchema);
      res.json({ ...r2.data, provider: r2.provider, model: r2.model, note: r2.note ?? null });
    } catch (e) { aiErr(e); }
  }));

  // Describe a meal in words; returns estimates for the user to review. Nothing is saved here.
  r.post('/meal-estimate', handler(async (req, res) => {
    const { text } = parse(z.object({ text: z.string().trim().min(3).max(500) }), req.body);
    try {
      const r2 = await askJson(userIdOf(req), 'food', 'Estimate the nutrition of this meal, typical Indian home portions unless stated. One item per food. Values are estimates.', text, mealEstimateSchema);
      res.json({ ...r2.data, provider: r2.provider, model: r2.model, note: r2.note ?? null });
    } catch (e) { aiErr(e); }
  }));

  // ── Food plan for a day: meals with times, from everything in Settings. Shown for approval; nothing saved. ──
  r.post('/food-plan', handler(async (req, res) => {
    const { date, request } = parse(z.object({ date: localDateSchema.optional(), request: z.string().trim().max(300).optional() }), req.body);
    const ctx = await userContext(userIdOf(req));
    const day = date ?? ctx.today;
    if (day < ctx.today || day > addDays(ctx.today, 14)) throw new AppError(400, 'bad_request', 'Pick today or a day in the next two weeks.');
    const from = addDays(ctx.today, -6);
    const [profile, prefs, weight, series, occ] = await Promise.all([
      prisma.profile.findUnique({ where: { userId: ctx.userId } }),
      prisma.preferences.findUnique({ where: { userId: ctx.userId } }),
      prisma.bodyMetric.findFirst({ where: { userId: ctx.userId, weightKg: { not: null } }, orderBy: { measuredAt: 'desc' }, select: { weightKg: true } }),
      healthSeries(ctx.userId, from, ctx.today, true),
      Promise.all([eventsInRange(ctx.userId, ctx.timeZone, day, day), classesInRange(ctx.userId, ctx.timeZone, day, day)]).then(([a, b]) => [...a, ...b]),
    ]);
    const avg = (xs: Array<number | null>) => { const v = xs.filter((x): x is number => x !== null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
    const t = (iso: string) => DateTime.fromISO(iso).setZone(ctx.timeZone).toFormat('HH:mm');
    const calorieTarget = prefs?.calorieTarget && prefs.calorieTarget >= MIN_PLAN_KCAL && prefs.calorieTarget <= 4500 ? prefs.calorieTarget : null;
    // Only times are shared from the calendar, never titles or notes.
    const facts = {
      day, weekday: DateTime.fromISO(day).toFormat('cccc'),
      person: { age: profile?.age ?? null, heightCm: profile?.heightCm ?? null, weightKg: weight?.weightKg ?? null },
      goals: { fitnessGoal: prefs?.fitnessGoal ?? null, fitnessLevel: prefs?.fitnessLevel ?? null, calorieTargetKcal: calorieTarget, proteinTargetG: prefs?.proteinTargetG ?? null, waterTargetMl: prefs?.waterTargetMl ?? null },
      food: { diet: prefs?.diet ?? null, avoid: prefs?.foodRestrictions ?? [], dailyFoodBudget: prefs?.foodBudgetMinor ? `${(prefs.foodBudgetMinor / 100).toFixed(0)} ${profile?.currency ?? 'INR'}` : null, healthConsiderations: prefs?.healthConsiderations ?? null },
      routine: { wake: prefs?.wakeTime ?? null, bed: prefs?.sleepTime ?? null, workOrCollege: prefs?.workStart && prefs.workEnd && (prefs.workDays ?? []).includes(DateTime.fromISO(day).weekday) ? `${prefs.workStart}-${prefs.workEnd}` : null, usualMealTimes: prefs?.mealTimes ?? null, workoutTime: prefs?.preferredWorkoutTime ?? null },
      busyTimes: occ.filter((o) => !o.allDay && o.isBusy && !o.description?.startsWith(FOOD_PLAN_MARK)).map((o) => `${t(o.start)}-${t(o.end)}`),
      lastSevenDaysAverages: { steps: avg(series.map((d) => d.steps)), activeEnergyKcal: avg(series.map((d) => d.activeEnergyKcal)), waterMl: avg(series.map((d) => d.waterMl)), workouts: series.reduce((a, d) => a + (d.workouts ?? 0), 0) },
      userRequest: request ?? null,
    };
    const task = [
      'Plan realistic meals with clock times for this one day, for a person in India. Use everyday, affordable home-style food that fits their diet, foods to avoid, budget and routine.',
      'Put each meal at a sensible time: respect wake and bed times, usual meal times, work hours and busy times (do not schedule over them); dinner at least 2 hours before bed.',
      `Total calories must be between ${MIN_PLAN_KCAL} and 3500 kcal; match the calorie and protein targets if given, otherwise estimate a moderate amount from age, height, weight, goal and activity. Never plan crash diets or fasting.`,
      'Give each meal 1-5 items with quantities and estimated nutrition, a short title (for example "Poha and curd"), and one short reason. Add one water tip.',
      'If health considerations are given, keep food gentle and note in "note" that a doctor or dietitian should be consulted. Missing values mean no data.',
    ].join(' ');
    try {
      const r2 = await askJson(ctx.userId, 'food', task, JSON.stringify(facts), foodPlanSchema);
      const meals = [...r2.data.meals].sort((a, b) => a.time.localeCompare(b.time));
      const total = meals.reduce((a, m) => a + m.items.reduce((x, i) => x + i.calories, 0), 0);
      if (total < MIN_PLAN_KCAL) throw new AiError('The suggested plan was too low in calories, so it was not shown. Try again.');
      res.json({ date: day, meals, totals: { calories: Math.round(total), proteinG: Math.round(meals.reduce((a, m) => a + m.items.reduce((x, i) => x + i.proteinG, 0), 0)) }, waterTip: r2.data.waterTip, note: r2.data.note, provider: r2.provider, model: r2.model, aiNote: r2.note ?? null });
    } catch (e) { aiErr(e); }
  }));

  /** You approved the plan: each meal becomes a calendar event (replacing an earlier approved plan for that day). */
  r.post('/food-plan/approve', handler(async (req, res) => {
    const body = parse(z.object({ date: localDateSchema, meals: foodPlanSchema.shape.meals }), req.body);
    const ctx = await userContext(userIdOf(req));
    if (body.date < ctx.today) throw new AppError(400, 'bad_request', 'That day has passed.');
    const dayStart = DateTime.fromISO(body.date, { zone: ctx.timeZone });
    const rows = body.meals.map((m) => {
      const start = DateTime.fromISO(`${body.date}T${m.time}`, { zone: ctx.timeZone });
      const kcal = Math.round(m.items.reduce((a, i) => a + i.calories, 0));
      return {
        userId: ctx.userId, title: `${SLOT_LABEL[m.slot]} · ${m.title}`, category: 'HEALTH' as const, source: 'manual' as const, isBusy: false, timeZone: ctx.timeZone,
        startAt: start.toJSDate(), endAt: start.plus({ minutes: m.durationMin }).toJSDate(),
        description: `${FOOD_PLAN_MARK}\n${m.items.map((i) => `• ${i.name} (${i.quantity}) ~${Math.round(i.calories)} kcal`).join('\n')}\nAbout ${kcal} kcal, estimated.${m.why ? `\n${m.why}` : ''}`,
      };
    });
    await prisma.$transaction([
      prisma.calendarEvent.deleteMany({ where: { userId: ctx.userId, source: 'manual', description: { startsWith: FOOD_PLAN_MARK }, startAt: { gte: dayStart.toJSDate(), lt: dayStart.plus({ days: 1 }).toJSDate() } } }),
      prisma.calendarEvent.createMany({ data: rows }),
    ]);
    res.status(201).json({ added: rows.length });
  }));
  return r;
}

const FOOD_PLAN_MARK = 'LIFEOS food plan';
const SLOT_LABEL = { BREAKFAST: 'Breakfast', MORNING_SNACK: 'Snack', LUNCH: 'Lunch', EVENING_SNACK: 'Snack', DINNER: 'Dinner' } as const;
