import { Router } from 'express';
import { z } from 'zod';
import { DateTime, addDays, localDateSchema, localDateToDbDate, normaliseQuery, searchStaticFoods } from '@lifeos/shared';
import { classesInRange, eventsInRange } from '../services/calendar';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { AppError, notFound } from '../lib/errors';
import { logger } from '../lib/logger';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { AiError, HOSTED_NO_OLLAMA, MIN_PLAN_KCAL, isHosted, foodPlanSchema, mealEstimateSchema, polishThought, suggestionsSchema } from '../services/ai';
import { OllamaError, ollamaModels } from '../services/ollama';
import { resolveSecret } from '../services/secrets';
import { healthSeries } from '../services/daily';
import { cachedAsk, lastSaved } from '../services/aiCache';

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
    const { area, fresh } = parse(z.object({ area: z.enum(['general', 'health']), fresh: z.boolean().optional() }), req.body);
    const ctx = await userContext(userIdOf(req));
    const from = addDays(ctx.today, -6);
    const [series, tasks, habitLogs, habits] = await Promise.all([
      healthSeries(ctx.userId, from, ctx.today, true),
      prisma.task.findMany({ where: { userId: ctx.userId, date: { gte: localDateToDbDate(from), lte: localDateToDbDate(ctx.today) } }, select: { status: true } }),
      prisma.habitLog.count({ where: { userId: ctx.userId, completed: true, date: { gte: localDateToDbDate(from) } } }),
      prisma.habit.findMany({ where: { userId: ctx.userId, archivedAt: null }, select: { name: true } }),
    ]);
    const facts = {
      tasksPlanned: tasks.length, tasksDone: tasks.filter((t) => t.status === 'COMPLETED').length,
      habits: habits.map((h) => h.name), habitCheckIns: habitLogs,
      waterMlAvg: avg(series.map((d) => d.waterMl)), stepsAvg: avg(series.map((d) => d.steps)),
      activeKcalAvg: avg(series.map((d) => d.activeEnergyKcal)), workouts: series.reduce((a, d) => a + (d.workouts ?? 0), 0),
    };
    const task = area === 'health'
      ? 'Last 7 days below (null = no data, not zero). Give 4 short, specific tips for water, walking, movement and food this week.'
      : 'Last 7 days below (null = no data). Give 4 short, specific tips to plan the week better: tasks, habits, focus, rest.';
    try {
      const r2 = await cachedAsk({
        userId: ctx.userId, area: area === 'health' ? 'health' : 'general', kind: 'suggestions', query: `${area}:${ctx.today}`,
        keyParts: [area, ctx.today, facts, fresh ? Date.now() : 0], ttlDays: 1, task, input: JSON.stringify(facts), schema: suggestionsSchema, maxOutputTokens: 600,
      });
      res.json({ ...r2.data, provider: r2.provider, model: r2.model, note: r2.note ?? null, cached: r2.cached });
    } catch (e) {
      const last = e instanceof AiError ? await lastSaved(ctx.userId, 'suggestions', suggestionsSchema) : null;
      if (last) return void res.json({ ...last.data, provider: 'saved', model: 'saved', cached: true, note: `${(e as Error).message} Showing your last saved suggestions.` });
      aiErr(e);
    }
  }));

  // Describe a meal in words; returns estimates for the user to review. Nothing is logged here.
  r.post('/meal-estimate', handler(async (req, res) => {
    const { text } = parse(z.object({ text: z.string().trim().min(3).max(500) }), req.body);
    const userId = userIdOf(req);
    const q = normaliseQuery(text);
    try {
      const r2 = await cachedAsk({
        userId, area: 'food', kind: 'meal-estimate', query: q, keyParts: [q], ttlDays: 180,
        task: 'Estimate nutrition per item of this meal (Indian home portions unless stated). One item per food.', input: text, schema: mealEstimateSchema, maxOutputTokens: 700,
      });
      res.json({ ...r2.data, provider: r2.provider, model: r2.model, note: r2.note ?? null, cached: r2.cached });
    } catch (e) {
      if (!(e instanceof AiError)) throw e;
      // Gemini failed: use the built-in list for the parts we recognise. No retry.
      const items = text.split(/,|\band\b|\bwith\b|\+/i).map((part) => part.replace(/\d+([.,]\d+)?|\b(cups?|pieces?|pcs|plates?|bowls?|glass(es)?|small|large|big|of|a|an)\b/gi, ' ').trim()).filter(Boolean).map((part) => searchStaticFoods({ q: part })[0]).filter((f): f is NonNullable<typeof f> => Boolean(f))
        .map((f) => ({ name: f.name, quantity: f.serving, calories: f.calories, proteinG: f.proteinG, carbsG: f.carbsG, fatG: f.fatG }));
      if (!items.length) aiErr(e);
      res.json({ items, note: `${e.message} These come from the built-in food list (approximate).`, provider: 'static', model: 'food list', cached: true });
    }
  }));

  // ── Food plan for a day: meals with times, from everything in Settings. Shown for approval; nothing saved. ──
  r.post('/food-plan', handler(async (req, res) => {
    const { date, request, fresh } = parse(z.object({ date: localDateSchema.optional(), request: z.string().trim().max(300).optional(), fresh: z.boolean().optional() }), req.body);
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
    const t = (iso: string) => DateTime.fromISO(iso).setZone(ctx.timeZone).toFormat('HH:mm');
    const calorieTarget = prefs?.calorieTarget && prefs.calorieTarget >= MIN_PLAN_KCAL && prefs.calorieTarget <= 4500 ? prefs.calorieTarget : null;
    // Only times are shared from the calendar, never titles or notes. Null = not set.
    const profileFacts = {
      day: `${day} ${DateTime.fromISO(day).toFormat('ccc')}`,
      person: { age: profile?.age ?? null, heightCm: profile?.heightCm ?? null, weightKg: weight?.weightKg ?? null },
      goal: { fitness: prefs?.fitnessGoal ?? null, kcal: calorieTarget, proteinG: prefs?.proteinTargetG ?? null, waterMl: prefs?.waterTargetMl ?? null },
      food: { diet: prefs?.diet ?? null, avoid: prefs?.foodRestrictions ?? [], budget: prefs?.foodBudgetMinor ? `${(prefs.foodBudgetMinor / 100).toFixed(0)} ${profile?.currency ?? 'INR'}/day` : null, health: prefs?.healthConsiderations ?? null },
      routine: { wake: prefs?.wakeTime ?? null, bed: prefs?.sleepTime ?? null, work: prefs?.workStart && prefs.workEnd && (prefs.workDays ?? []).includes(DateTime.fromISO(day).weekday) ? `${prefs.workStart}-${prefs.workEnd}` : null, meals: prefs?.mealTimes ?? null, workout: prefs?.preferredWorkoutTime ?? null },
      busy: occ.filter((o) => !o.allDay && o.isBusy).map((o) => `${t(o.start)}-${t(o.end)}`),
      request: request ? normaliseQuery(request) : null,
    };
    const facts = { ...profileFacts, avg7d: { steps: avg(series.map((d) => d.steps)), activeKcal: avg(series.map((d) => d.activeEnergyKcal)) } };
    const task = [
      'Plan one realistic day of Indian home-style meals with clock times (HH:mm), fitting diet, foods to avoid, budget and routine.',
      'Avoid busy times; dinner 2+ hours before bed.',
      `Total ${MIN_PLAN_KCAL}-3500 kcal, matching kcal/protein goals if given. No crash diets or fasting.`,
      'Each meal: 1-5 items with quantity and nutrition, a short title, one short reason. Add one water tip. If health notes are given, say in "note" to consult a doctor or dietitian.',
    ].join(' ');
    const shape = (data: z.infer<typeof foodPlanSchema>) => {
      const meals = [...data.meals].sort((a, b) => a.time.localeCompare(b.time));
      const total = meals.reduce((a, m) => a + m.items.reduce((x, i) => x + i.calories, 0), 0);
      return { meals, total, totals: { calories: Math.round(total), proteinG: Math.round(meals.reduce((a, m) => a + m.items.reduce((x, i) => x + i.proteinG, 0), 0)) } };
    };
    try {
      // The key leaves out the 7-day averages, so planning the same day again (same settings and request) is free.
      const r2 = await cachedAsk({
        userId: ctx.userId, area: 'food', kind: 'food-plan', query: day, keyParts: [profileFacts, fresh ? Date.now() : 0], ttlDays: 14,
        task, input: JSON.stringify(facts), schema: foodPlanSchema, maxOutputTokens: 2048,
        accept: (d) => (shape(d).total < MIN_PLAN_KCAL ? 'The suggested plan was too low in calories, so it was not shown. Try again.' : null),
      });
      const p = shape(r2.data);
      res.json({ date: day, meals: p.meals, totals: p.totals, waterTip: r2.data.waterTip, note: r2.data.note, provider: r2.provider, model: r2.model, aiNote: r2.note ?? null, cached: r2.cached });
    } catch (e) {
      const last = e instanceof AiError ? await lastSaved(ctx.userId, 'food-plan', foodPlanSchema, { query: day }) : null;
      if (last && shape(last.data).total >= MIN_PLAN_KCAL) {
        const p = shape(last.data);
        return void res.json({ date: day, meals: p.meals, totals: p.totals, waterTip: last.data.waterTip, note: last.data.note, provider: 'saved', model: 'saved', cached: true, aiNote: `${(e as Error).message} Showing your last saved plan for this day.` });
      }
      aiErr(e);
    }
  }));

  /**
   * You approved the plan: each meal goes into your Food diary for that day (one place for food), with its
   * time. Approving again for the same day replaces the earlier approved plan; food you logged yourself stays.
   */
  r.post('/food-plan/approve', handler(async (req, res) => {
    const body = parse(z.object({ date: localDateSchema, meals: foodPlanSchema.shape.meals }), req.body);
    const ctx = await userContext(userIdOf(req));
    if (body.date < ctx.today) throw new AppError(400, 'bad_request', 'That day has passed.');
    const date = localDateToDbDate(body.date);
    const dayStart = DateTime.fromISO(body.date, { zone: ctx.timeZone });
    await prisma.$transaction(async (tx) => {
      await tx.meal.deleteMany({ where: { userId: ctx.userId, date, notes: { startsWith: FOOD_PLAN_MARK } } });
      // Plans approved before this change were put on the calendar; that day's copy is replaced here.
      await tx.calendarEvent.deleteMany({ where: { userId: ctx.userId, source: 'manual', description: { startsWith: FOOD_PLAN_MARK }, startAt: { gte: dayStart.toJSDate(), lt: dayStart.plus({ days: 1 }).toJSDate() } } });
      for (const m of body.meals) {
        await tx.meal.create({
          data: {
            userId: ctx.userId, date, slot: m.slot, source: 'manual', notes: `${FOOD_PLAN_MARK}: ${m.title}`.slice(0, 300),
            eatenAt: DateTime.fromISO(`${body.date}T${m.time}`, { zone: ctx.timeZone }).toJSDate(),
            items: { create: m.items.map((i) => ({ userId: ctx.userId, name: `${i.name} (${i.quantity})`.slice(0, 100), servings: 1, calories: Math.round(i.calories), proteinG: i.proteinG, carbsG: i.carbsG, fatG: i.fatG, fibreG: 0 })) },
          },
        });
      }
    });
    res.status(201).json({ added: body.meals.length, date: body.date });
  }));
  return r;
}

export const FOOD_PLAN_MARK = 'LIFEOS food plan';
const avg = (xs: Array<number | null>) => { const v = xs.filter((x): x is number => x !== null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
