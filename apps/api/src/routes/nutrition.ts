import { Router } from 'express';
import { z } from 'zod';
import {
  MEAL_SLOTS, NUTRITION_ESTIMATE_NOTE, STATIC_FOOD_NOTE, SOUTH_INDIAN_FOODS, addDays, dbDateToLocalDate, fitsDiet, foodCreateSchema, localDateSchema,
  localDateToDbDate, mealItemCreateSchema, mealItemUpdateSchema, normaliseQuery, scaleNutrients, searchStaticFoods, staticFoodById, suggestSwaps, sumNutrients,
  type Nutrients, type StaticFood,
} from '@lifeos/shared';
import type { FoodItem, MealSlot } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { AppError, badRequest, notFound } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { toJson } from '../lib/serialize';
import { AiError } from '../services/ai';
import { cachedAsk } from '../services/aiCache';
import { FOOD_PLAN_MARK } from './ai';

const dbd = (d: string) => localDateToDbDate(d);
const nutrientsOf = (f: Pick<FoodItem, 'calories' | 'proteinG' | 'carbsG' | 'fatG' | 'fibreG'>): Nutrients =>
  ({ calories: f.calories, proteinG: f.proteinG, carbsG: f.carbsG, fatG: f.fatG, fibreG: f.fibreG });
const staticTags = (f: StaticFood) => (f.veg ? ['veg'] : ['nonveg']);

/** One result row in food search, whatever it came from. Values are per serving and approximate. */
const foodHitSchema = z.object({
  name: z.string().trim().min(1).max(100),
  serving: z.string().trim().min(1).max(60),
  calories: z.number().min(0).max(3000),
  proteinG: z.number().min(0).max(300),
  carbsG: z.number().min(0).max(500),
  fatG: z.number().min(0).max(300),
  fibreG: z.number().min(0).max(100).default(0),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  veg: z.boolean(),
});
export const foodSearchSchema = z.object({ foods: z.array(foodHitSchema).min(1).max(10) });

/** One day's diary, grouped by meal. Returned after every change so the list updates at once. */
async function dayPayload(userId: string, day: string) {
  const [meals, prefs] = await Promise.all([
    prisma.meal.findMany({ where: { userId, date: dbd(day) }, include: { items: { orderBy: { id: 'asc' } } }, orderBy: [{ eatenAt: 'asc' }, { createdAt: 'asc' }] }),
    prisma.preferences.findUnique({ where: { userId } }),
  ]);
  const slots = MEAL_SLOTS.map((slot) => {
    const ms = meals.filter((m) => m.slot === slot);
    const items = ms.flatMap((m) => m.items.map((i) => ({
      ...(toJson(i) as object), planned: Boolean(m.notes?.startsWith(FOOD_PLAN_MARK)), time: m.eatenAt?.toISOString() ?? null,
    })));
    const all = ms.flatMap((m) => m.items);
    return { slot, items, totals: all.length ? sumNutrients(all.map(nutrientsOf)) : null };
  });
  const all = meals.flatMap((m) => m.items);
  return {
    date: day, slots,
    totals: all.length ? sumNutrients(all.map(nutrientsOf)) : null,
    targets: { calories: prefs?.calorieTarget ?? null, proteinG: prefs?.proteinTargetG ?? null },
    note: NUTRITION_ESTIMATE_NOTE,
  };
}

export function nutritionRouter() {
  const r = Router();

  // ── Your own saved foods (the South Indian list is static, in the app itself) ──
  r.get('/foods', handler(async (req, res) => {
    const userId = userIdOf(req);
    const [rows, prefs] = await Promise.all([
      prisma.foodItem.findMany({ where: { userId }, orderBy: { name: 'asc' }, take: 500 }),
      prisma.preferences.findUnique({ where: { userId } }),
    ]);
    res.json(rows.map((f) => ({ ...(toJson(f) as object), fitsDiet: fitsDiet(f.tags, prefs?.diet, prefs?.foodRestrictions ?? []) })));
  }));
  r.post('/foods', handler(async (req, res) => {
    const userId = userIdOf(req);
    const input = parse(foodCreateSchema, req.body);
    const row = await prisma.foodItem.create({ data: { ...input, userId, valueSource: 'Entered by you', isEstimated: true, source: 'manual' } });
    res.status(201).json(toJson(row));
  }));
  r.delete('/foods/:id', handler(async (req, res) => {
    const { count } = await prisma.foodItem.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!count) throw notFound('Food');
    res.status(204).end();
  }));

  /**
   * Submitted food search. Order: 1. static list, 2.–3. saved results (your foods and saved Gemini answers in
   * the database; the in-memory cache sits in front of Gemini), 4. Gemini, only when nothing was found or you
   * ask for more. Gemini answers are saved under the normalised text, so the same search never pays twice.
   */
  r.post('/search', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { q: raw, more } = parse(z.object({ q: z.string().trim().min(2, 'Type at least 2 letters').max(80), more: z.boolean().optional() }), req.body);
    const q = normaliseQuery(raw);
    const words = q.split(' ');
    const staticHits = searchStaticFoods({ q }).slice(0, 30);
    const [own, savedRows] = await Promise.all([
      prisma.foodItem.findMany({ where: { userId, AND: words.map((w) => ({ name: { contains: w, mode: 'insensitive' as const } })) }, take: 20 }),
      prisma.aiCache.findMany({ where: { userId, kind: 'food-search', AND: words.map((w) => ({ query: { contains: w } })) }, orderBy: { createdAt: 'desc' }, take: 5 }),
    ]);
    const saved = dedupe(savedRows.flatMap((row) => { const p = foodSearchSchema.safeParse(row.data); return p.success ? p.data.foods : []; }));
    const base = { query: q, static: staticHits, own: toJson(own), saved, note: STATIC_FOOD_NOTE };
    if (!more && (staticHits.length || own.length || saved.length)) return void res.json({ ...base, ai: [], source: 'local' });
    try {
      const r2 = await cachedAsk({
        userId, area: 'food', kind: 'food-search', query: q, keyParts: [q], ttlDays: 365, maxOutputTokens: 1024,
        task: 'List up to 8 common Indian dishes or foods matching this search, one typical serving each, approximate nutrition. mealType is breakfast, lunch, dinner or snack.',
        input: q, schema: foodSearchSchema,
      });
      res.json({ ...base, ai: r2.data.foods, source: r2.cached ? 'saved' : 'gemini', provider: r2.provider, model: r2.model, cached: r2.cached });
    } catch (e) {
      if (!(e instanceof AiError)) throw e;
      // No retry: show what we have locally with a clear message.
      res.json({ ...base, ai: [], source: 'local', message: `${e.message} Showing results from the food list and your saved foods.` });
    }
  }));

  r.get('/swaps', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { staticFoodId, foodItemId } = parse(z.object({ staticFoodId: z.string().max(80).optional(), foodItemId: z.string().max(40).optional() }), req.query);
    const prefs = await prisma.preferences.findUnique({ where: { userId } });
    const pool = SOUTH_INDIAN_FOODS.map((f) => ({ id: f.id, name: f.name, tags: staticTags(f), calories: f.calories, proteinG: f.proteinG, carbsG: f.carbsG, fatG: f.fatG, fibreG: f.fibreG, serving: f.serving }));
    let food: (typeof pool)[number] | undefined;
    if (staticFoodId) food = pool.find((p) => p.id === staticFoodId);
    else if (foodItemId) {
      const f = await prisma.foodItem.findFirst({ where: { id: foodItemId, userId } });
      if (f) food = { id: f.id, name: f.name, tags: f.tags, ...nutrientsOf(f), serving: f.servingDesc };
    }
    if (!food) throw notFound('Food');
    res.json(suggestSwaps(food, pool, prefs?.diet ?? null, prefs?.foodRestrictions ?? []).map((s) => ({ food: s.food, reasons: s.reasons })));
  }));

  // ── Diary ──
  r.get('/day', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { date } = parse(z.object({ date: localDateSchema.optional() }), req.query);
    res.json(await dayPayload(ctx.userId, date ?? ctx.today));
  }));
  /** Log a food in the Food diary (never the calendar). Returns the updated day. */
  r.post('/items', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(mealItemCreateSchema, req.body);
    if (input.date > addDays(ctx.today, 14)) throw badRequest('Some fields need attention', { fields: { date: 'Food can be planned up to two weeks ahead' } });
    let name: string; let base: Nutrients; let foodItemId: string | null = null; let staticFoodId: string | null = null;
    if (input.staticFoodId) {
      const f = staticFoodById(input.staticFoodId);
      if (!f) throw badRequest('Some fields need attention', { fields: { staticFoodId: 'Food not found' } });
      name = `${f.name} (${f.serving})`; base = { calories: f.calories, proteinG: f.proteinG, carbsG: f.carbsG, fatG: f.fatG, fibreG: f.fibreG }; staticFoodId = f.id;
    } else if (input.foodItemId) {
      const f = await prisma.foodItem.findFirst({ where: { id: input.foodItemId, userId: ctx.userId } });
      if (!f) throw badRequest('Some fields need attention', { fields: { foodItemId: 'Food not found' } });
      name = f.name; base = nutrientsOf(f); foodItemId = f.id;
    } else {
      name = input.custom!.name; base = input.custom!;
    }
    // Your own entries go in your meal for that slot, never inside an approved Gemini plan.
    const meal = (await prisma.meal.findFirst({ where: { userId: ctx.userId, date: dbd(input.date), slot: input.slot as MealSlot, OR: [{ notes: null }, { NOT: { notes: { startsWith: FOOD_PLAN_MARK } } }] } }))
      ?? (await prisma.meal.create({ data: { userId: ctx.userId, date: dbd(input.date), slot: input.slot as MealSlot, source: 'manual' } }));
    await prisma.mealItem.create({ data: { userId: ctx.userId, mealId: meal.id, foodItemId, staticFoodId, name, servings: input.servings, ...scaleNutrients(base, input.servings) } });
    res.status(201).json(await dayPayload(ctx.userId, input.date));
  }));
  r.patch('/items/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const it = await prisma.mealItem.findFirst({ where: { id: String(req.params.id), userId }, include: { meal: { select: { date: true } } } });
    if (!it) throw notFound('Meal item');
    const { servings } = parse(mealItemUpdateSchema, req.body);
    const perServing = { calories: it.calories / it.servings, proteinG: it.proteinG / it.servings, carbsG: it.carbsG / it.servings, fatG: it.fatG / it.servings, fibreG: it.fibreG / it.servings };
    await prisma.mealItem.update({ where: { id: it.id }, data: { servings, ...scaleNutrients(perServing, servings) } });
    res.json(await dayPayload(userId, dbDateToLocalDate(it.meal.date)));
  }));
  r.delete('/items/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const it = await prisma.mealItem.findFirst({ where: { id: String(req.params.id), userId }, include: { meal: { select: { date: true } } } });
    if (!it) throw notFound('Meal item');
    await prisma.mealItem.delete({ where: { id: it.id } });
    if (!(await prisma.mealItem.count({ where: { mealId: it.mealId } }))) await prisma.meal.delete({ where: { id: it.mealId } });
    res.json(await dayPayload(userId, dbDateToLocalDate(it.meal.date)));
  }));

  // ── History for the calories chart ──
  r.get('/history', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const q = parse(z.object({ from: localDateSchema, to: localDateSchema }), req.query);
    if (q.to < q.from) throw badRequest('The end date is before the start date');
    if (q.to > addDays(q.from, 400)) throw new AppError(400, 'bad_request', 'Pick at most about a year');
    const items = await prisma.mealItem.findMany({ where: { userId: ctx.userId, meal: { date: { gte: dbd(q.from), lte: dbd(q.to) } } }, include: { meal: { select: { date: true } } } });
    const by = new Map<string, Nutrients[]>();
    for (const i of items) {
      const d = dbDateToLocalDate(i.meal.date);
      by.set(d, [...(by.get(d) ?? []), nutrientsOf(i)]);
    }
    const days: Array<{ date: string } & { [K in keyof Nutrients]: number | null }> = [];
    for (let d = q.from; d <= q.to; d = addDays(d, 1)) {
      const xs = by.get(d);
      const t = xs ? sumNutrients(xs) : null;
      days.push({ date: d, calories: t?.calories ?? null, proteinG: t?.proteinG ?? null, carbsG: t?.carbsG ?? null, fatG: t?.fatG ?? null, fibreG: t?.fibreG ?? null });
    }
    res.json({ days });
  }));
  return r;
}

function dedupe<T extends { name: string }>(xs: T[]): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => { const k = x.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}
