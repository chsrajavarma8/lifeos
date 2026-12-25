import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app';
import { resetDb, signedInUser } from './helpers';
import { fdcFood, fdcSearch, parseNutrients } from '../src/services/fdc';

const app = createApp({ registerLimit: 1000 });
beforeAll(resetDb);
const today = () => DateTime.now().setZone('Asia/Kolkata').toISODate()!;
type Ex = { id: string; name: string; builtIn: boolean };

describe('fitness', () => {
  it('library is seeded once and is read-only', async () => {
    const c = await signedInUser(app);
    const lib = (await c.get('/api/fitness/exercises').expect(200)).body as Ex[];
    expect(lib.length).toBeGreaterThan(40);
    const again = (await c.get('/api/fitness/exercises').expect(200)).body as Ex[];
    expect(again.length).toBe(lib.length);
    await c.del(`/api/fitness/exercises/${lib[0]!.id}`).expect(404);
    const mine = (await c.post('/api/fitness/exercises', { name: 'Mace swing', category: 'FULL_BODY', equipment: 'mace' }).expect(201)).body;
    await c.del(`/api/fitness/exercises/${mine.id}`).expect(204);
  });

  it('plan needs all answers, then waits for approval', async () => {
    const c = await signedInUser(app);
    const req = (await c.get('/api/fitness/plan/requirements').expect(200)).body;
    expect(req.missing).toHaveLength(5);
    const refused = await c.post('/api/fitness/plan/propose').expect(400);
    expect(refused.body.error.details.missing).toHaveLength(5);
    await c.patch('/api/settings/preferences', { fitnessLevel: 'beginner', fitnessGoal: 'general_health', gymAccess: false, equipment: ['dumbbells'], experience: 'New to training', recoveryNeeds: 'none' }).expect(200);
    const p = (await c.post('/api/fitness/plan/propose').expect(201)).body;
    expect(p.payload.daysPerWeek).toBe(3);
    expect(p.payload.days.filter((d: { rest: boolean }) => d.rest)).toHaveLength(4);
    expect((await c.get('/api/fitness/routines')).body).toHaveLength(0); // not active yet
    await c.post(`/api/fitness/plan/proposals/${p.id}/approve`).expect(200);
    const routines = (await c.get('/api/fitness/routines')).body;
    expect(routines).toHaveLength(3);
    expect(routines[0].exercises.length).toBeGreaterThan(2);
    await c.post(`/api/fitness/plan/proposals/${p.id}/approve`).expect(400);
    // A second approved plan replaces only plan-made routines.
    await c.post('/api/fitness/routines', { name: 'My own', exercises: [] }).expect(201);
    const p2 = (await c.post('/api/fitness/plan/propose').expect(201)).body;
    await c.post(`/api/fitness/plan/proposals/${p2.id}/approve`).expect(200);
    expect((await c.get('/api/fitness/routines')).body).toHaveLength(4);
  });

  it('records a workout from a routine, flags records, estimates calories only with weight', async () => {
    const c = await signedInUser(app);
    const lib = (await c.get('/api/fitness/exercises')).body as Ex[];
    const squat = lib.find((e) => e.name === 'Goblet squat')!;
    const routine = (await c.post('/api/fitness/routines', { name: 'Legs', exercises: [{ exerciseId: squat.id, targetSets: 2, targetReps: 10, targetWeightKg: 10, restSec: 60 }] }).expect(201)).body;
    const w = (await c.post('/api/fitness/workouts', { date: today(), routineId: routine.id }).expect(201)).body;
    let full = (await c.get(`/api/fitness/workouts/${w.id}`).expect(200)).body;
    expect(full.sets).toHaveLength(2);
    expect(full.sets.every((s: { completed: boolean }) => !s.completed)).toBe(true);
    expect(full.restByExercise[squat.id]).toBe(60);
    const first = (await c.patch(`/api/fitness/sets/${full.sets[0].id}`, { completed: true }).expect(200)).body;
    expect(first.newRecord).toBe(true); // first ever
    await c.patch(`/api/fitness/workouts/${w.id}`, { status: 'COMPLETED', durationMin: 30 }).expect(200);
    full = (await c.get(`/api/fitness/workouts/${w.id}`)).body;
    expect(full.sets).toHaveLength(1); // unticked set dropped
    expect(full.caloriesEst).toBeNull();

    await c.post('/api/health/body', { weightKg: 70 });
    const w2 = (await c.post('/api/fitness/workouts', { date: today(), title: 'Legs again' }).expect(201)).body;
    const s1 = (await c.post(`/api/fitness/workouts/${w2.id}/sets`, { exerciseId: squat.id, reps: 10, weightKg: 10 }).expect(201)).body;
    expect(s1.newRecord).toBe(false);
    const s2 = (await c.post(`/api/fitness/workouts/${w2.id}/sets`, { exerciseId: squat.id, reps: 8, weightKg: 14 }).expect(201)).body;
    expect(s2.newRecord).toBe(true);
    const done = (await c.patch(`/api/fitness/workouts/${w2.id}`, { status: 'COMPLETED', durationMin: 60 }).expect(200)).body;
    expect(done.caloriesEst).toBe(350);
    const recs = (await c.get('/api/fitness/records').expect(200)).body;
    expect(recs.find((r: { exerciseId: string }) => r.exerciseId === squat.id)).toMatchObject({ heaviestKg: 14 });
    const hist = (await c.get(`/api/fitness/exercises/${squat.id}/history`)).body;
    expect(hist[0]).toMatchObject({ topWeightKg: 14, totalReps: 28 });

    const sum = (await c.get('/api/fitness/summary').expect(200)).body;
    expect(sum.doneThisWeek).toBe(2);
    const rest = (await c.post('/api/fitness/workouts', { date: today(), isRestDay: true }).expect(201)).body;
    await c.post(`/api/fitness/workouts/${rest.id}/sets`, { exerciseId: squat.id, reps: 1 }).expect(400);
    await c.post('/api/fitness/workouts', { date: today(), isRestDay: true }).expect(200); // idempotent
  });
});

describe('nutrition', () => {
  it('diary by slot with estimated totals; custom items; edits; delete', async () => {
    const c = await signedInUser(app);
    const empty = (await c.get(`/api/nutrition/day?date=${today()}`).expect(200)).body;
    expect(empty.totals).toBeNull();
    expect(empty.slots).toHaveLength(5);
    const foods = (await c.get('/api/nutrition/foods?q=idli').expect(200)).body;
    expect(foods[0]).toMatchObject({ name: 'Idli', isEstimated: true, builtIn: true });
    expect(foods[0].valueSource).toMatch(/IFCT/);
    const a = (await c.post('/api/nutrition/items', { date: today(), slot: 'BREAKFAST', foodItemId: foods[0].id, servings: 1.5 }).expect(201)).body;
    expect(a.calories).toBe(210);
    await c.post('/api/nutrition/items', { date: today(), slot: 'LUNCH', custom: { name: 'Office thali', calories: 650, proteinG: 18, carbsG: 90, fatG: 22, fibreG: 8 } }).expect(201);
    await c.post('/api/nutrition/items', { date: today(), slot: 'LUNCH' }).expect(400);
    let d = (await c.get(`/api/nutrition/day?date=${today()}`)).body;
    expect(d.totals.calories).toBe(860);
    expect(d.note).toMatch(/estimates/);
    await c.patch(`/api/nutrition/items/${a.id}`, { servings: 3 }).expect(200);
    d = (await c.get(`/api/nutrition/day?date=${today()}`)).body;
    expect(d.slots[0].totals.calories).toBe(420);
    await c.del(`/api/nutrition/items/${a.id}`).expect(204);
    d = (await c.get(`/api/nutrition/day?date=${today()}`)).body;
    expect(d.slots[0].totals).toBeNull();
    const h = (await c.get(`/api/nutrition/history?from=${today()}&to=${today()}`)).body;
    expect(h.days[0].calories).toBe(650);
  });

  it('diet filter, swaps, weekly plan and groceries', async () => {
    const c = await signedInUser(app);
    await c.patch('/api/settings/preferences', { diet: 'vegetarian' });
    const veg = (await c.get('/api/nutrition/foods?fitDiet=true')).body as Array<{ name: string; tags: string[]; id: string }>;
    expect(veg.some((f) => f.tags.includes('nonveg') || f.tags.includes('egg'))).toBe(false);
    const paratha = veg.find((f) => f.name === 'Aloo paratha')!;
    const swaps = (await c.get(`/api/nutrition/foods/${paratha.id}/swaps`).expect(200)).body;
    expect(swaps.length).toBeGreaterThan(0);
    expect(swaps.every((s: { food: { tags: string[] } }) => !s.food.tags.includes('egg'))).toBe(true);

    const poha = veg.find((f) => f.name === 'Poha')!;
    const day = today();
    await c.post('/api/nutrition/plan/items', { date: day, slot: 'BREAKFAST', foodItemId: poha.id }).expect(201);
    await c.post('/api/nutrition/plan/items', { date: DateTime.fromISO(day).plus({ days: 1 }).toISODate(), slot: 'BREAKFAST', foodItemId: poha.id, servings: 2 }).expect(201);
    const plan = (await c.get(`/api/nutrition/plan?week=${day}`).expect(200)).body;
    expect(plan.items.length).toBeGreaterThanOrEqual(1);
    await c.post('/api/nutrition/plan/groceries/generate', { week: day }).expect(200);
    await c.post('/api/nutrition/groceries', { name: 'Curry leaves', week: day }).expect(201);
    await c.post('/api/nutrition/plan/groceries/generate', { week: day }).expect(200); // regenerate: no duplicates, manual kept
    const g = (await c.get(`/api/nutrition/plan?week=${day}`)).body.groceries as Array<{ id: string; name: string; quantity: string }>;
    expect(g.filter((x) => x.name === 'Poha')).toHaveLength(1);
    expect(g.find((x) => x.name === 'Curry leaves')).toBeTruthy();
    await c.patch(`/api/nutrition/groceries/${g[0]!.id}`, { checked: true }).expect(200);
    await c.post('/api/nutrition/day/from-plan', { date: day, slot: 'BREAKFAST' }).expect(200);
    expect((await c.get(`/api/nutrition/day?date=${day}`)).body.slots[0].items).toHaveLength(1);
  });

  it('USDA is optional and explains how to enable it', async () => {
    const c = await signedInUser(app);
    expect((await c.get('/api/nutrition/usda/status')).body.configured).toBe(false);
    const r = await c.get('/api/nutrition/usda/search?q=rice').expect(400);
    expect(r.body.error.message).toMatch(/Settings → Integrations/);
  });
});

describe('FDC client (mocked API)', () => {
  it('sends the key in a header and parses both nutrient shapes', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(String(url)).not.toContain('secret-key');
      expect((init?.headers as Record<string, string>)['X-Api-Key']).toBe('secret-key');
      if (String(url).endsWith('/foods/search')) {
        return new Response(JSON.stringify({ foods: [{ fdcId: 1, description: 'Rice, white, cooked', dataType: 'SR Legacy', foodNutrients: [
          { nutrientId: 1008, unitName: 'KCAL', value: 130 }, { nutrientId: 1003, unitName: 'G', value: 2.69 }, { nutrientNumber: '205', unitName: 'G', value: 28.2 },
        ] }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ fdcId: 2, description: 'Lentils', foodNutrients: [
        { nutrient: { id: 1008, number: '208', unitName: 'kcal' }, amount: 116 }, { nutrient: { id: 1079, number: '291', unitName: 'g' }, amount: 7.9 },
      ] }), { status: 200 });
    });
    const s = await fdcSearch('secret-key', 'rice', fetchMock as unknown as typeof fetch);
    expect(s[0]).toMatchObject({ fdcId: 1, per100g: { calories: 130, proteinG: 2.7, carbsG: 28.2, fatG: 0 } });
    const f = await fdcFood('secret-key', 2, fetchMock as unknown as typeof fetch);
    expect(f.per100g).toMatchObject({ calories: 116, fibreG: 7.9 });
  });
  it('maps errors to helpful messages', async () => {
    const bad = (async () => new Response('', { status: 403 })) as unknown as typeof fetch;
    await expect(fdcSearch('k', 'x', bad)).rejects.toThrow(/rejected the API key/);
    const down = (async () => { throw new Error('ENOTFOUND'); }) as unknown as typeof fetch;
    await expect(fdcFood('k', 1, down)).rejects.toThrow(/Could not reach/);
    expect(parseNutrients([{ nutrientId: 1008, unitName: 'kJ', value: 500 }]).calories).toBe(0);
  });
});
