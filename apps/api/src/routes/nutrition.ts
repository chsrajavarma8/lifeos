import { Router } from 'express';
import { z } from 'zod';
import {
  MEAL_SLOTS, NUTRITION_ESTIMATE_NOTE, addDays, dbDateToLocalDate, fitsDiet, foodCreateSchema, groceryCreateSchema, groceryList, groceryUpdateSchema,
  isoWeekday, localDateSchema, localDateToDbDate, mealItemCreateSchema, mealItemUpdateSchema, planItemCreateSchema, scaleNutrients, suggestSwaps,
  sumNutrients, type Nutrients,
} from '@lifeos/shared';
import type { FoodItem, MealSlot } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { badRequest, notFound } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { toJson } from '../lib/serialize';
import { ensureLibrary } from '../seed/library';
import { resolveSecret } from '../services/secrets';
import { fdcFood, fdcSearch, FdcError } from '../services/fdc';

const dbd = (d: string) => localDateToDbDate(d);
const visibleFood = (userId: string) => ({ OR: [{ userId: null }, { userId }] });
const nutrientsOf = (f: Pick<FoodItem, 'calories' | 'proteinG' | 'carbsG' | 'fatG' | 'fibreG'>): Nutrients =>
  ({ calories: f.calories, proteinG: f.proteinG, carbsG: f.carbsG, fatG: f.fatG, fibreG: f.fibreG });
const weekStartOf = (d: string) => addDays(d, 1 - isoWeekday(d));

async function visibleFoodById(userId: string, id: string) {
  const f = await prisma.foodItem.findFirst({ where: { id, ...visibleFood(userId) } });
  if (!f) throw badRequest('Some fields need attention', { fields: { foodItemId: 'Food not found' } });
  return f;
}

export function nutritionRouter() {
  const r = Router();

  // ── Foods ──
  r.get('/foods', handler(async (req, res) => {
    const userId = userIdOf(req);
    await ensureLibrary();
    const q = parse(z.object({ q: z.string().max(80).optional(), fitDiet: z.enum(['true', 'false']).optional() }), req.query);
    const [rows, prefs] = await Promise.all([
      prisma.foodItem.findMany({
        where: { ...visibleFood(userId), ...(q.q ? { name: { contains: q.q, mode: 'insensitive' as const } } : {}) },
        orderBy: { name: 'asc' }, take: 200,
      }),
      prisma.preferences.findUnique({ where: { userId } }),
    ]);
    const list = rows.map((f) => ({ ...(toJson(f) as object), builtIn: f.userId === null, fitsDiet: fitsDiet(f.tags, prefs?.diet, prefs?.foodRestrictions ?? []) }));
    res.json(q.fitDiet === 'true' ? list.filter((f) => f.fitsDiet) : list);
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
  r.get('/foods/:id/swaps', handler(async (req, res) => {
    const userId = userIdOf(req);
    const food = await visibleFoodById(userId, String(req.params.id));
    const [pool, prefs] = await Promise.all([prisma.foodItem.findMany({ where: visibleFood(userId) }), prisma.preferences.findUnique({ where: { userId } })]);
    const swaps = suggestSwaps(food, pool, prefs?.diet ?? null, prefs?.foodRestrictions ?? []);
    res.json(swaps.map((s) => ({ food: toJson(s.food), reasons: s.reasons })));
  }));

  // ── USDA FoodData Central (optional; key from Settings → Integrations, or USDA_FDC_API_KEY in .env) ──
  const usdaKey = async (userId: string) => {
    const k = await resolveSecret(userId, 'USDA_FDC');
    if (!k.secret) throw badRequest('USDA search is not set up. Add your USDA key in Settings → Integrations.');
    return k.secret;
  };
  r.get('/usda/status', handler(async (req, res) => { res.json({ configured: (await resolveSecret(userIdOf(req), 'USDA_FDC')).secret !== null }); }));
  r.get('/usda/search', handler(async (req, res) => {
    const key = await usdaKey(userIdOf(req));
    const { q } = parse(z.object({ q: z.string().trim().min(2).max(80) }), req.query);
    try { res.json(await fdcSearch(key, q)); }
    catch (e) { if (e instanceof FdcError) throw badRequest(e.message); throw e; }
  }));
  r.post('/usda/import', handler(async (req, res) => {
    const userId = userIdOf(req);
    const key = await usdaKey(userId);
    const { fdcId } = parse(z.object({ fdcId: z.number().int().positive() }), req.body);
    const existing = await prisma.foodItem.findFirst({ where: { userId, fdcId } });
    if (existing) return void res.json(toJson(existing));
    let f;
    try { f = await fdcFood(key, fdcId); }
    catch (e) { if (e instanceof FdcError) throw badRequest(e.message); throw e; }
    const row = await prisma.foodItem.create({
      data: { userId, name: f.name.slice(0, 100), servingDesc: '100 g', servingGrams: 100, ...f.per100g, valueSource: `USDA FoodData Central #${fdcId}`, isEstimated: true, fdcId, tags: [], source: 'import' },
    });
    res.status(201).json(toJson(row));
  }));

  // ── Diary ──
  r.get('/day', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { date } = parse(z.object({ date: localDateSchema.optional() }), req.query);
    const day = date ?? ctx.today;
    const [meals, prefs] = await Promise.all([
      prisma.meal.findMany({ where: { userId: ctx.userId, date: dbd(day) }, include: { items: { include: { foodItem: { select: { valueSource: true } } } } } }),
      prisma.preferences.findUnique({ where: { userId: ctx.userId } }),
    ]);
    const slots = MEAL_SLOTS.map((slot) => {
      const items = meals.filter((m) => m.slot === slot).flatMap((m) => m.items);
      return { slot, items: toJson(items), totals: items.length ? sumNutrients(items.map(nutrientsOf)) : null };
    });
    const all = meals.flatMap((m) => m.items);
    res.json({
      date: day,
      slots,
      totals: all.length ? sumNutrients(all.map(nutrientsOf)) : null,
      targets: { calories: prefs?.calorieTarget ?? null, proteinG: prefs?.proteinTargetG ?? null },
      note: NUTRITION_ESTIMATE_NOTE,
    });
  }));
  r.post('/items', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(mealItemCreateSchema, req.body);
    if (input.date > addDays(ctx.today, 1)) throw badRequest('Some fields need attention', { fields: { date: 'Meals can’t be logged that far ahead; use the weekly planner' } });
    const food = input.foodItemId ? await visibleFoodById(ctx.userId, input.foodItemId) : null;
    const base = food ? nutrientsOf(food) : input.custom!;
    const meal = (await prisma.meal.findFirst({ where: { userId: ctx.userId, date: dbd(input.date), slot: input.slot as MealSlot } }))
      ?? (await prisma.meal.create({ data: { userId: ctx.userId, date: dbd(input.date), slot: input.slot as MealSlot, source: 'manual' } }));
    const item = await prisma.mealItem.create({
      data: { userId: ctx.userId, mealId: meal.id, foodItemId: food?.id ?? null, name: food?.name ?? input.custom!.name, servings: input.servings, ...scaleNutrients(base, input.servings) },
    });
    res.status(201).json(toJson(item));
  }));
  r.patch('/items/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const it = await prisma.mealItem.findFirst({ where: { id: String(req.params.id), userId } });
    if (!it) throw notFound('Meal item');
    const { servings } = parse(mealItemUpdateSchema, req.body);
    const perServing = { calories: it.calories / it.servings, proteinG: it.proteinG / it.servings, carbsG: it.carbsG / it.servings, fatG: it.fatG / it.servings, fibreG: it.fibreG / it.servings };
    res.json(toJson(await prisma.mealItem.update({ where: { id: it.id }, data: { servings, ...scaleNutrients(perServing, servings) } })));
  }));
  r.delete('/items/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const it = await prisma.mealItem.findFirst({ where: { id: String(req.params.id), userId } });
    if (!it) throw notFound('Meal item');
    await prisma.mealItem.delete({ where: { id: it.id } });
    if (!(await prisma.mealItem.count({ where: { mealId: it.mealId } }))) await prisma.meal.delete({ where: { id: it.mealId } });
    res.status(204).end();
  }));
  /** Copy a planned day's items into the diary (only when you choose to). */
  r.post('/day/from-plan', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { date, slot } = parse(z.object({ date: localDateSchema, slot: z.enum(MEAL_SLOTS) }), req.body);
    const planned = await prisma.mealPlanItem.findMany({ where: { userId: ctx.userId, date: dbd(date), slot: slot as MealSlot }, include: { foodItem: true } });
    if (!planned.length) throw badRequest('Nothing is planned for that meal');
    const meal = (await prisma.meal.findFirst({ where: { userId: ctx.userId, date: dbd(date), slot: slot as MealSlot } }))
      ?? (await prisma.meal.create({ data: { userId: ctx.userId, date: dbd(date), slot: slot as MealSlot, source: 'manual' } }));
    await prisma.mealItem.createMany({
      data: planned.filter((p) => p.foodItem).map((p) => ({ userId: ctx.userId, mealId: meal.id, foodItemId: p.foodItemId, name: p.name, servings: p.servings, ...scaleNutrients(nutrientsOf(p.foodItem!), p.servings) })),
    });
    res.json({ ok: true, added: planned.length });
  }));

  // ── Weekly planner ──
  async function planFor(userId: string, weekStart: string) {
    return (await prisma.mealPlan.findFirst({ where: { userId, weekStart: dbd(weekStart) } }))
      ?? prisma.mealPlan.create({ data: { userId, weekStart: dbd(weekStart), active: true } });
  }
  r.get('/plan', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const q = parse(z.object({ week: localDateSchema.optional() }), req.query);
    const weekStart = weekStartOf(q.week ?? ctx.today);
    const plan = await prisma.mealPlan.findFirst({ where: { userId: ctx.userId, weekStart: dbd(weekStart) }, include: { items: { include: { foodItem: true } }, groceries: { orderBy: { name: 'asc' } } } });
    const items = plan?.items ?? [];
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((date) => {
      const its = items.filter((x) => dbDateToLocalDate(x.date) === date);
      const n = its.filter((x) => x.foodItem).map((x) => scaleNutrients(nutrientsOf(x.foodItem!), x.servings));
      return { date, totals: n.length ? sumNutrients(n) : null };
    });
    res.json({ weekStart, planId: plan?.id ?? null, items: toJson(items), days, groceries: toJson(plan?.groceries ?? []) });
  }));
  r.post('/plan/items', handler(async (req, res) => {
    const userId = userIdOf(req);
    const input = parse(planItemCreateSchema, req.body);
    const food = await visibleFoodById(userId, input.foodItemId);
    const plan = await planFor(userId, weekStartOf(input.date));
    const row = await prisma.mealPlanItem.create({ data: { userId, mealPlanId: plan.id, date: dbd(input.date), slot: input.slot as MealSlot, foodItemId: food.id, name: food.name, servings: input.servings } });
    res.status(201).json(toJson(row));
  }));
  r.delete('/plan/items/:id', handler(async (req, res) => {
    const { count } = await prisma.mealPlanItem.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!count) throw notFound('Plan item');
    res.status(204).end();
  }));
  r.post('/plan/copy-previous', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const { week } = parse(z.object({ week: localDateSchema }), req.body);
    const ws = weekStartOf(week);
    const prev = await prisma.mealPlan.findFirst({ where: { userId: ctx.userId, weekStart: dbd(addDays(ws, -7)) }, include: { items: true } });
    if (!prev?.items.length) throw badRequest('Last week has no planned meals to copy');
    const plan = await planFor(ctx.userId, ws);
    await prisma.mealPlanItem.createMany({ data: prev.items.map((i) => ({ userId: ctx.userId, mealPlanId: plan.id, date: dbd(addDays(dbDateToLocalDate(i.date), 7)), slot: i.slot, foodItemId: i.foodItemId, name: i.name, servings: i.servings })) });
    res.json({ ok: true, copied: prev.items.length });
  }));

  // ── Groceries ──
  r.post('/plan/groceries/generate', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { week } = parse(z.object({ week: localDateSchema }), req.body);
    const plan = await prisma.mealPlan.findFirst({ where: { userId, weekStart: dbd(weekStartOf(week)) }, include: { items: { include: { foodItem: true } } } });
    if (!plan?.items.length) throw badRequest('Plan some meals for this week first');
    const list = groceryList(plan.items.map((i) => ({ name: i.name, servings: i.servings, servingDesc: i.foodItem?.servingDesc })));
    await prisma.$transaction([
      // Keep items you've ticked or added yourself; refresh the generated ones.
      prisma.groceryItem.deleteMany({ where: { userId, mealPlanId: plan.id, checked: false, quantity: { contains: ' × ' } } }),
      prisma.groceryItem.createMany({ data: list.map((g) => ({ userId, mealPlanId: plan.id, name: g.name, quantity: g.quantity })) }),
    ]);
    res.json({ ok: true, count: list.length });
  }));
  r.post('/groceries', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(groceryCreateSchema.extend({ week: localDateSchema.optional() }), req.body);
    const plan = await planFor(ctx.userId, weekStartOf(input.week ?? ctx.today));
    res.status(201).json(toJson(await prisma.groceryItem.create({ data: { userId: ctx.userId, mealPlanId: plan.id, name: input.name, quantity: input.quantity ?? null } })));
  }));
  r.patch('/groceries/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const g = await prisma.groceryItem.findFirst({ where: { id: String(req.params.id), userId } });
    if (!g) throw notFound('Grocery item');
    const input = parse(groceryUpdateSchema, req.body);
    res.json(toJson(await prisma.groceryItem.update({ where: { id: g.id }, data: Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) })));
  }));
  r.delete('/groceries/:id', handler(async (req, res) => {
    const { count } = await prisma.groceryItem.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!count) throw notFound('Grocery item');
    res.status(204).end();
  }));

  // ── History for charts ──
  r.get('/history', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const q = parse(z.object({ from: localDateSchema, to: localDateSchema }), req.query);
    if (q.to < q.from) throw badRequest('The end date is before the start date');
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
